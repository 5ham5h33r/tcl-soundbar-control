"""Window geometry and the limited local UI bridge."""
import http.client
import json
import threading
import unittest

from desktop.app import Server
from desktop.windowing import compact_bounds


class WindowLayoutTests(unittest.TestCase):
    def setUp(self):
        self.modes = []
        def resize(mode):
            self.modes.append(mode)
            return dict(mode=mode)
        self.server = Server(0, resize)
        self.worker = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.worker.start()
        self.port = self.server.server_port
        self.headers = {"Origin": "http://127.0.0.1:" + str(self.port),
                        "Content-Type": "application/json", "X-App-Token": self.server.window_token}

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()

    def post(self, body, headers=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.port)
        connection.request("POST", "/window-layout", json.dumps(body), self.headers if headers is None else headers)
        response = connection.getresponse()
        status = response.status
        response.read()
        connection.close()
        return status

    def test_only_explicit_local_window_modes_are_accepted(self):
        self.assertEqual(self.post(dict(mode="compact")), 200)
        self.assertEqual(self.post(dict(mode="auto")), 200)
        for body in (dict(mode="maximize"), dict(mode="compact", pid=123), [], dict(mode=2)):
            self.assertEqual(self.post(body), 400)
        self.assertEqual(self.modes, ["compact", "auto"])

    def test_foreign_origins_forms_and_missing_tokens_cannot_resize(self):
        for change in ({"Origin": "https://evil.test"}, {"Origin": "null"}, {"X-App-Token": ""},
                       {"Host": "evil.test"}):
            self.assertEqual(self.post(dict(mode="compact"), self.headers | change), 403)
        self.assertEqual(self.post(dict(mode="compact"), self.headers | {"Content-Type": "text/plain"}), 400)
        self.assertEqual(self.modes, [])

    def test_unavailable_window_is_reported_without_claiming_success(self):
        def unavailable(_mode):
            raise RuntimeError("The app window is not ready.")
        self.server.window_layout = unavailable
        self.assertEqual(self.post(dict(mode="compact")), 409)


class GeometryTests(unittest.TestCase):
    def test_compact_fits_taskbars_small_screens_and_mixed_dpi_monitors(self):
        for work, current, dpi in (
            ((0, 0, 1920, 1040), (200, 100, 1480, 900), 96),
            ((-1920, 40, 0, 1080), (-1900, 40, -50, 1080), 144),
            ((0, 0, 1024, 700), (0, 0, 1024, 700), 192),
            ((0, 0, 320, 480), (0, 0, 320, 480), 96),
        ):
            with self.subTest(work=work, dpi=dpi):
                x, y, width, height = compact_bounds(work, current, dpi)
                self.assertGreater(width, 0)
                self.assertGreater(height, 0)
                self.assertGreaterEqual(x, work[0])
                self.assertGreaterEqual(y, work[1])
                self.assertLessEqual(x + width, work[2])
                self.assertLessEqual(y + height, work[3])
                self.assertLessEqual(width, 460 * dpi / 96)


if __name__ == "__main__":
    unittest.main()
