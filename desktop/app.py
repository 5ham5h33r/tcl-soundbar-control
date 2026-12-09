"""Windows tray host with native Bluetooth, local UI, and media controls."""
import argparse
import ctypes
import hashlib
import json
import mimetypes
import os
import secrets
from pathlib import Path
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit
from urllib.request import urlopen

VERSION = "1.1.0"
APP_ID = "tcl-s55h-control"
PUBLIC = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent)) / "public"
CSP = ("default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; "
       "connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, port, window_layout=None, media=None, bluetooth=None):
        self.window_layout = window_layout
        self.media = media
        self.bluetooth = bluetooth
        self.window_token = secrets.token_urlsafe(32)
        super().__init__(("127.0.0.1", port), Handler)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def send(self, status, body=b"", content_type="application/json"):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
        self.send_response(status)
        for name, value in {
            "Content-Type": content_type, "Content-Length": str(len(body)),
            "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
            "Referrer-Policy": "no-referrer", "Content-Security-Policy": CSP,
            "Permissions-Policy": "bluetooth=(self), microphone=()",
        }.items():
            self.send_header(name, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_GET(self):
        if self.headers.get("Host") not in (
                "127.0.0.1:" + str(self.server.server_port),
                "localhost:" + str(self.server.server_port)):
            self.send(403, dict(error="Local access only."))
            return
        path = unquote(urlsplit(self.path).path)
        if path == "/app-info.json":
            self.send(200, dict(appId=APP_ID, browserApp=True, version=VERSION,
                                windowControls=bool(self.server.window_layout),
                                windowToken=self.server.window_token if self.server.window_layout else None,
                                mediaControls=bool(self.server.media and self.server.media.available),
                                mediaToken=self.server.window_token if self.server.media else None,
                                bluetoothControls=self.server.bluetooth is not None,
                                bluetoothToken=self.server.window_token if self.server.bluetooth else None))
            return
        if path in ("/bluetooth-state", "/bluetooth-devices"):
            if not self.local_request():
                return
            if not self.server.bluetooth:
                self.send(501, dict(error="Native Windows Bluetooth is unavailable."))
                return
            try:
                self.send(200, self.server.bluetooth.call("snapshot" if path == "/bluetooth-state" else "scan"))
            except RuntimeError as error:
                self.send(503, dict(error=str(error)))
            return
        if path == "/media-session":
            if not self.local_request():
                return
            if not self.server.media or not self.server.media.available:
                self.send(501, dict(error="Windows media controls are unavailable."))
                return
            try:
                self.send(200, self.server.media.snapshot())
            except (RuntimeError, OSError):
                self.send(503, dict(error="Windows media is unavailable. Try again later."))
            return
        file = (PUBLIC / ("index.html" if path == "/" else path.lstrip("/"))).resolve()
        if not file.is_relative_to(PUBLIC.resolve()) or "\\" in path:
            self.send(403, dict(error="Forbidden."))
        elif file.is_file():
            mime = "text/javascript" if file.suffix == ".js" else mimetypes.guess_type(file.name)[0]
            self.send(200, file.read_bytes(), mime or "application/octet-stream")
        else:
            self.send(404, dict(error="Not found."))

    do_HEAD = do_GET

    def local_request(self, require_origin=False):
        host = self.headers.get("Host")
        origin = self.headers.get("Origin")
        expected = "http://" + (host or "")
        valid = (host in ("127.0.0.1:" + str(self.server.server_port),
                          "localhost:" + str(self.server.server_port))
                 and (origin == expected if require_origin else origin in (None, expected))
                 and secrets.compare_digest(self.headers.get("X-App-Token", "").encode(),
                                            self.server.window_token.encode()))
        if not valid:
            self.send(403, dict(error="Local app request required."))
        return valid

    def do_POST(self):
        if self.path == "/bluetooth-command":
            if not self.local_request(require_origin=True):
                return
            if not self.server.bluetooth:
                self.send(501, dict(error="Native Windows Bluetooth is unavailable."))
                return
            try:
                from desktop.native_bluetooth import validate_command
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= 512 or self.headers.get("Content-Type", "").split(";")[0] != "application/json":
                    raise ValueError("Use a valid Bluetooth command.")
                action, values = validate_command(json.loads(self.rfile.read(length)))
            except (ValueError, TypeError) as error:
                self.send(400, dict(error=str(error)))
                return
            try:
                self.send(200, self.server.bluetooth.call(action, **values))
            except RuntimeError as error:
                self.send(409, dict(error=str(error)))
            return
        if self.path == "/media-command":
            if not self.local_request(require_origin=True):
                return
            if not self.server.media or not self.server.media.available:
                self.send(501, dict(error="Windows media controls are unavailable."))
                return
            try:
                length = int(self.headers.get("Content-Length", "0"))
                if not 0 < length <= 256 or self.headers.get("Content-Type", "").split(";")[0] != "application/json":
                    raise ValueError()
                body = json.loads(self.rfile.read(length))
                if (not isinstance(body, dict) or set(body) != {"sessionId", "action"}
                        or not isinstance(body["sessionId"], str) or not 0 < len(body["sessionId"]) <= 64
                        or body["action"] not in ("play", "pause", "next", "previous")):
                    raise ValueError()
            except (ValueError, TypeError):
                self.send(400, dict(error="Choose a current media session and playback action."))
                return
            try:
                self.send(200, self.server.media.command(body["sessionId"], body["action"]))
            except (RuntimeError, OSError) as error:
                self.send(409, dict(error=str(error)))
            return
        if self.path != "/window-layout":
            self.send(405, dict(error="This launcher has no soundbar control API."))
            return
        host = self.headers.get("Host")
        if (host not in ("127.0.0.1:" + str(self.server.server_port), "localhost:" + str(self.server.server_port))
                or self.headers.get("Origin") != "http://" + host
                or not secrets.compare_digest(self.headers.get("X-App-Token", "").encode(), self.server.window_token.encode())):
            self.send(403, dict(error="Local app request required."))
            return
        if not self.server.window_layout:
            self.send(501, dict(error="Window sizing is unavailable."))
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 128 or self.headers.get("Content-Type", "").split(";")[0] != "application/json":
                raise ValueError()
            body = json.loads(self.rfile.read(length))
            if not isinstance(body, dict) or set(body) != {"mode"} or body["mode"] not in ("compact", "auto"):
                raise ValueError()
        except (ValueError, TypeError):
            self.send(400, dict(error="Choose compact or auto window layout."))
            return
        try:
            self.send(200, self.server.window_layout(body["mode"]))
        except (RuntimeError, OSError) as error:
            self.send(409, dict(error=str(error)))


def browser_command(port, data_dir):
    candidates = [
        Path(os.environ.get("PROGRAMFILES", "")) / "Google/Chrome/Application/chrome.exe",
        Path(os.environ.get("LOCALAPPDATA", "")) / "Google/Chrome/Application/chrome.exe",
        Path(os.environ.get("PROGRAMFILES(X86)", "")) / "Microsoft/Edge/Application/msedge.exe",
        Path(os.environ.get("PROGRAMFILES", "")) / "Microsoft/Edge/Application/msedge.exe",
    ]
    browser = next((candidate for candidate in candidates if candidate.is_file()), None)
    if browser is None:
        raise RuntimeError("Install Google Chrome or Microsoft Edge to use Bluetooth control.")
    profile = "Chrome" if browser.name == "chrome.exe" else "Edge"
    return [str(browser), "--enable-features=WebBluetoothNewPermissionsBackend",
            "--user-data-dir=" + str(Path(data_dir) / profile),
            "--no-first-run", "--no-default-browser-check",
            "--app=http://localhost:" + str(port)]



def _read_instance(data_dir):
    try:
        value = json.loads((Path(data_dir) / "instance.json").read_text())
        return value if isinstance(value, dict) else {}
    except (OSError, ValueError):
        return {}


def _record_server(data_dir, port):
    record = _read_instance(data_dir)
    record.update(port=port)
    record.pop("hostWindow", None)
    record.pop("hostPid", None)
    if not _browser_process_alive(record.get("browserPid")):
        record.pop("browserPid", None)
    (Path(data_dir) / "instance.json").write_text(json.dumps(record))


def _browser_process_alive(pid, executable=None):
    if os.name != "nt" or type(pid) is not int or pid <= 0:
        return False
    from ctypes import wintypes
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    kernel.OpenProcess.restype = wintypes.HANDLE
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    handle = kernel.OpenProcess(0x1000, False, pid)
    if not handle:
        return False
    try:
        buffer = ctypes.create_unicode_buffer(32768)
        size = wintypes.DWORD(len(buffer))
        query = kernel.QueryFullProcessImageNameW
        query.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
        if not query(handle, 0, buffer, ctypes.byref(size)):
            return False
        actual = Path(buffer.value)
        return (actual.name.lower() in ("chrome.exe", "msedge.exe")
                and (executable is None or str(actual).lower() == str(executable).lower()))
    finally:
        kernel.CloseHandle(handle)


def _find_browser_window(pid, include_hidden=False):
    if os.name != "nt":
        return False
    from ctypes import wintypes
    user = ctypes.WinDLL("user32", use_last_error=True)
    callback_type = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    user.EnumWindows.argtypes = [callback_type, wintypes.LPARAM]
    user.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
    user.IsWindowVisible.argtypes = [wintypes.HWND]
    user.IsIconic.argtypes = [wintypes.HWND]
    user.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
    user.ShowWindowAsync.argtypes = [wintypes.HWND, ctypes.c_int]
    user.SetForegroundWindow.argtypes = [wintypes.HWND]
    matches = []

    @callback_type
    def visit(window, _parameter):
        owner = wintypes.DWORD()
        user.GetWindowThreadProcessId(window, ctypes.byref(owner))
        if owner.value == pid and (include_hidden or user.IsWindowVisible(window)):
            title = ctypes.create_unicode_buffer(512)
            user.GetWindowTextW(window, title, len(title))
            if title.value.startswith("TCL S55H"):
                matches.append(window)
                return False
        return True

    user.EnumWindows(visit, 0)
    return matches[0] if matches else None


def _find_app_window(data_dir, include_hidden=False):
    from desktop.window_host import find_host
    window = find_host(data_dir)
    if window:
        if include_hidden:
            return window
        user = ctypes.WinDLL("user32", use_last_error=True)
        user.IsWindowVisible.argtypes = [ctypes.c_void_p]
        return window if user.IsWindowVisible(window) else None
    pid = _read_instance(data_dir).get("browserPid")
    return _find_browser_window(pid, include_hidden) if _browser_process_alive(pid) else None


def _focus_browser_window(pid):
    window = _find_browser_window(pid, include_hidden=True)
    if not window:
        return False
    from ctypes import wintypes
    user = ctypes.WinDLL("user32", use_last_error=True)
    user.IsIconic.argtypes = [wintypes.HWND]
    user.IsWindowVisible.argtypes = [wintypes.HWND]
    user.ShowWindowAsync.argtypes = [wintypes.HWND, ctypes.c_int]
    user.SetForegroundWindow.argtypes = [wintypes.HWND]
    if user.IsIconic(window) or not user.IsWindowVisible(window):
        user.ShowWindowAsync(window, 9)
    user.SetForegroundWindow(window)
    return True


def open_browser(port, data_dir):
    from desktop.window_host import find_host
    window = find_host(data_dir)
    if window:
        from desktop.tray_popup import NativePopup
        NativePopup().show(window)
        return
    command = browser_command(port, data_dir)
    instance = _read_instance(data_dir)
    pid = instance.get("browserPid")
    if _browser_process_alive(pid):
        if _focus_browser_window(pid):
            return
        # A second launch can arrive before the first app window has appeared.
        import time
        for _ in range(10):
            time.sleep(0.1)
            if _focus_browser_window(pid):
                return
    keep_pid = _browser_process_alive(pid, command[0])
    process = subprocess.Popen(command, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if Path(data_dir).is_dir() and (keep_pid or type(process.pid) is int):
        instance["browserPid"] = pid if keep_pid else process.pid
        (Path(data_dir) / "instance.json").write_text(json.dumps(instance))


def make_tray_popup(port, data_dir):
    from desktop.tray_popup import TrayPopup
    from desktop.window_host import WindowHost, find_host
    def find_window():
        return find_host(data_dir)
    def launch():
        import time
        open_browser(port, data_dir)
        deadline = time.monotonic() + 12
        while True:
            pid = _read_instance(data_dir).get("browserPid")
            child = _find_browser_window(pid, include_hidden=True) if _browser_process_alive(pid) else None
            if child:
                WindowHost(child, data_dir).start()
                return
            if time.monotonic() >= deadline:
                raise RuntimeError("The browser controls did not open. Use Open soundbar controls to retry.")
            time.sleep(.05)
    def report_error(error):
        if os.name == "nt":
            ctypes.windll.user32.MessageBoxW(None, error, "Soundbar controls", 0x10)
    from desktop.always_on_top import AlwaysOnTop
    from desktop.tray_popup import NativePopup
    native = NativePopup()
    preference = AlwaysOnTop(data_dir, find_window, native.set_topmost)
    return TrayPopup(find_window, launch, native=native, on_error=report_error, always_on_top=preference)


def existing_port(data_dir):
    try:
        port = json.loads((data_dir / "instance.json").read_text())["port"]
        with urlopen("http://127.0.0.1:" + str(port) + "/app-info.json", timeout=1) as response:
            info = json.load(response)
        return port if info.get("appId") == APP_ID and info.get("browserApp") is True else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


def icon_image():
    from PIL import Image, ImageDraw
    image = Image.new("RGBA", (64, 64))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((1, 1, 62, 62), radius=15, fill="#202020")
    for x, height in ((16, 12), (24, 24), (32, 38), (40, 24), (48, 12)):
        draw.rounded_rectangle((x-2, 32-height//2, x+2, 32+height//2), radius=2, fill="#60cdff")
    return image


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--port", type=int, default=4173)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--no-tray", action="store_true")
    parser.add_argument("--data-dir", type=Path,
                        default=Path(os.environ.get("LOCALAPPDATA", Path.home())) / "TCLSoundbarControl")
    args = parser.parse_args()
    if args.self_test:
        args.no_browser = args.no_tray = True
        args.port = 0
    args.data_dir.mkdir(parents=True, exist_ok=True)
    mutex = None
    if os.name == "nt":
        kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel.CreateMutexW.restype = ctypes.c_void_p
        name = "Local\\TCLSoundbar-" + hashlib.sha256(str(args.data_dir.resolve()).lower().encode()).hexdigest()[:20]
        mutex = kernel.CreateMutexW(None, False, name)
        if ctypes.get_last_error() == 183:
            port = existing_port(args.data_dir)
            if port and not args.no_browser:
                if args.no_tray:
                    open_browser(port, args.data_dir)
                else:
                    popup = make_tray_popup(port, args.data_dir)
                    popup.show()
                    popup.worker.join(timeout=15)
            return 0 if port else 1
    server = None
    popup = None
    try:
        preferred = args.port
        try:
            previous = json.loads((args.data_dir / "instance.json").read_text())["port"]
            if args.port == 4173 and 4173 <= previous < 4183:
                preferred = previous
        except (OSError, ValueError, KeyError, TypeError):
            pass
        for port in dict.fromkeys([preferred, *range(args.port, args.port + 10)]):
            try:
                from desktop.windowing import WindowLayout
                def find_app_window():
                    return _find_app_window(args.data_dir)
                from desktop.media import MediaBridge
                from desktop.native_bluetooth import NativeBluetooth, helper_path
                bluetooth = NativeBluetooth(args.data_dir) if helper_path().is_file() else None
                server = Server(port, WindowLayout(args.data_dir, find_app_window), MediaBridge(), bluetooth)
                break
            except OSError:
                continue
        if server is None:
            raise OSError("No local app port is available.")
        if server.bluetooth:
            threading.Thread(target=server.bluetooth.warm, daemon=True, name="Windows Bluetooth startup").start()
        _record_server(args.data_dir, server.server_port)
        worker = threading.Thread(target=server.serve_forever, daemon=True, name="Local web app")
        worker.start()
        if not args.no_browser:
            if args.no_tray:
                open_browser(server.server_port, args.data_dir)
            else:
                popup = make_tray_popup(server.server_port, args.data_dir)
        if args.self_test:
            from desktop.media import check_bindings
            from desktop.native_bluetooth import helper_path
            check_bindings()
            if getattr(sys, "frozen", False):
                assert helper_path().is_file(), "Native Bluetooth component is missing."
            if helper_path().is_file():
                native_check = subprocess.run([str(helper_path()), "--self-test"], capture_output=True,
                                              text=True, timeout=20,
                                              creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
                assert native_check.returncode == 0 and json.loads(native_check.stdout).get("ok") is True
            import pystray
            assert icon_image().size == (64, 64)
            assert existing_port(args.data_dir) == server.server_port
            assert "--enable-features=WebBluetoothNewPermissionsBackend" in browser_command(server.server_port, args.data_dir)
            with urlopen("http://127.0.0.1:" + str(server.server_port) + "/", timeout=5) as response:
                assert b"dashboard-view" in response.read()
        elif args.no_tray:
            worker.join()
        else:
            import pystray
            tray = pystray.Icon("TCL Soundbar Control", icon_image(), "TCL S55H - Soundbar Control")
            from desktop.tray_popup import tray_menu
            if popup is None:
                popup = make_tray_popup(server.server_port, args.data_dir)
            popup.on_error = lambda error: tray.notify(error, "Soundbar controls")
            def exit_app(icon, _item):
                popup.stop()
                icon.stop()
            from desktop.startup import WindowsStartup
            tray.menu = tray_menu(pystray, popup, exit_app, WindowsStartup(), popup.always_on_top)
            def ready(icon):
                icon.visible = True
                if not args.no_browser:
                    popup.show()
            tray.run(setup=ready)
    except KeyboardInterrupt:
        pass
    except Exception as error:
        if os.name == "nt" and not args.no_browser:
            ctypes.windll.user32.MessageBoxW(None, str(error), "Soundbar Control", 0x10)
            return 1
        raise
    finally:
        if popup:
            popup.stop()
        if server:
            if server.bluetooth:
                server.bluetooth.close()
            if server.media:
                server.media.close()
            server.shutdown()
            server.server_close()
        if mutex:
            kernel.CloseHandle.argtypes = [ctypes.c_void_p]
            kernel.CloseHandle(mutex)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
