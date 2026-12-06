"""Launcher, browser profile, singleton, and file isolation checks."""
import http.client
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import threading
import unittest
from unittest.mock import patch

from desktop.app import Server, APP_ID, browser_command, existing_port, open_browser


class ServerTests(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.server = Server(0)
        self.worker = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.worker.start()
        self.port = self.server.server_port

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.temp.cleanup()

    def request(self, method, path, headers=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.port)
        connection.request(method, path, headers=headers or {})
        result = connection.getresponse()
        status, body, response_headers = result.status, result.read(), dict(result.getheaders())
        connection.close()
        return status, body, response_headers

    def test_loopback_assets_security_headers_and_head(self):
        status, body, headers = self.request("GET", "/")
        self.assertEqual(status, 200)
        self.assertIn(b"dashboard-view", body)
        self.assertIn("frame-ancestors 'none'", headers["Content-Security-Policy"])
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertEqual(self.request("HEAD", "/")[1], b"")
        self.assertEqual(self.request("GET", "/remembered.js")[2]["Content-Type"], "text/javascript")

    def test_private_files_and_foreign_hosts_are_blocked(self):
        for path in ("/../desktop/app.py", "/%2e%2e/desktop/app.py", "/..%5cdesktop/app.py"):
            self.assertEqual(self.request("GET", path)[0], 403)
        self.assertEqual(self.request("GET", "/.research/ble-candidates.json")[0], 404)
        self.assertEqual(self.request("GET", "/", {"Host": "evil.test"})[0], 403)

    def test_no_remote_control_api_is_exposed(self):
        self.assertEqual(self.request("POST", "/api/setting")[0], 405)
        self.assertEqual(self.request("GET", "/api/state")[0], 404)
        info = json.loads(self.request("GET", "/app-info.json")[1])
        self.assertEqual(info["appId"], APP_ID)
        self.assertTrue(info["browserApp"])

    def test_existing_launcher_is_validated_before_reuse(self):
        data_dir = Path(self.temp.name)
        (data_dir / "instance.json").write_text(json.dumps(dict(port=self.port)))
        self.assertEqual(existing_port(data_dir), self.port)
        (data_dir / "instance.json").write_text("[]")
        self.assertIsNone(existing_port(data_dir))
        (data_dir / "instance.json").write_text("{invalid")
        self.assertIsNone(existing_port(data_dir))


class BrowserTests(unittest.TestCase):
    def test_browser_profile_and_permission_feature_are_scoped_to_this_app(self):
        with TemporaryDirectory() as root:
            browser = Path(root) / "Google/Chrome/Application/chrome.exe"
            browser.parent.mkdir(parents=True)
            browser.touch()
            with patch.dict(os.environ, {"PROGRAMFILES": root, "PROGRAMFILES(X86)": root, "LOCALAPPDATA": root}):
                command = browser_command(4174, Path(root) / "app-data")
            self.assertEqual(command[0], str(browser))
            self.assertIn("--enable-features=WebBluetoothNewPermissionsBackend", command)
            self.assertIn("--user-data-dir=" + str(Path(root) / "app-data/Chrome"), command)
            self.assertIn("--app=http://localhost:4174", command)
            self.assertFalse(any("experimental-web-platform" in item for item in command))

    def test_edge_fallback_and_missing_browser_error(self):
        with TemporaryDirectory() as root:
            with patch.dict(os.environ, {"PROGRAMFILES": root, "PROGRAMFILES(X86)": root, "LOCALAPPDATA": root}):
                with self.assertRaisesRegex(RuntimeError, "Chrome or Microsoft Edge"):
                    browser_command(4173, Path(root) / "app-data")
                browser = Path(root) / "Microsoft/Edge/Application/msedge.exe"
                browser.parent.mkdir(parents=True)
                browser.touch()
                self.assertEqual(browser_command(4173, Path(root) / "app-data")[0], str(browser))

    def test_open_launches_the_packaged_app_window(self):
        with patch("desktop.app.browser_command", return_value=["browser.exe", "--app=http://localhost:4174"]):
            with patch("desktop.app.subprocess.Popen") as launch:
                open_browser(4174, Path("app-data"))
            self.assertEqual(launch.call_args.args[0], ["browser.exe", "--app=http://localhost:4174"])


    def test_existing_controls_window_is_reused(self):
        with TemporaryDirectory() as root:
            data_dir = Path(root)
            (data_dir / "instance.json").write_text(json.dumps(dict(port=4174, browserPid=4321)))
            with patch("desktop.app.browser_command", return_value=["browser.exe"]):
                with patch("desktop.app._browser_process_alive", return_value=True):
                    with patch("desktop.app._focus_browser_window", return_value=True) as focus:
                        with patch("desktop.app.subprocess.Popen") as launch:
                            open_browser(4174, data_dir)
            focus.assert_called_once_with(4321)
            launch.assert_not_called()

    def test_background_browser_keeps_its_root_pid_when_a_window_is_reopened(self):
        with TemporaryDirectory() as root:
            data_dir = Path(root)
            (data_dir / "instance.json").write_text(json.dumps(dict(port=4174, browserPid=4321)))
            with patch("desktop.app.browser_command", return_value=["browser.exe"]):
                with patch("desktop.app._browser_process_alive", return_value=True):
                    with patch("desktop.app._focus_browser_window", return_value=False):
                        with patch("time.sleep"):
                            with patch("desktop.app.subprocess.Popen") as launch:
                                launch.return_value.pid = 5678
                                open_browser(4174, data_dir)
            self.assertEqual(json.loads((data_dir / "instance.json").read_text())["browserPid"], 4321)
            launch.assert_called_once()

    def test_exited_browser_is_replaced_and_the_new_pid_is_remembered(self):
        with TemporaryDirectory() as root:
            data_dir = Path(root)
            (data_dir / "instance.json").write_text(json.dumps(dict(port=4174, browserPid=4321)))
            with patch("desktop.app.browser_command", return_value=["browser.exe"]):
                with patch("desktop.app._browser_process_alive", return_value=False):
                    with patch("desktop.app.subprocess.Popen") as launch:
                        launch.return_value.pid = 5678
                        open_browser(4174, data_dir)
            value = json.loads((data_dir / "instance.json").read_text())
            self.assertEqual(value["browserPid"], 5678)
            self.assertEqual(value["port"], 4174)


if __name__ == "__main__":
    unittest.main()
