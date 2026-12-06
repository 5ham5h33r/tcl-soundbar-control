"""Loopback launcher for the verified browser Bluetooth transport."""
import argparse
import ctypes
import hashlib
import json
import mimetypes
import os
from pathlib import Path
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit
from urllib.request import urlopen

VERSION = "0.2.0"
APP_ID = "tcl-s55h-control"
PUBLIC = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent)) / "public"
CSP = ("default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; "
       "connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, port):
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
            self.send(200, dict(appId=APP_ID, browserApp=True, version=VERSION))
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

    def do_POST(self):
        self.send(405, dict(error="This launcher only serves local app files."))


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


def open_browser(port, data_dir):
    subprocess.Popen(browser_command(port, data_dir),
                     creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))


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
    draw.rounded_rectangle((1, 1, 62, 62), radius=15, fill="#273e52")
    for x, height in ((16, 12), (24, 24), (32, 38), (40, 24), (48, 12)):
        draw.rounded_rectangle((x-2, 32-height//2, x+2, 32+height//2), radius=2, fill="#b8dcfa")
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
                open_browser(port, args.data_dir)
            return 0 if port else 1
    server = None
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
                server = Server(port)
                break
            except OSError:
                continue
        if server is None:
            raise OSError("No local app port is available.")
        (args.data_dir / "instance.json").write_text(json.dumps(dict(port=server.server_port)))
        worker = threading.Thread(target=server.serve_forever, daemon=True, name="Local web app")
        worker.start()
        if not args.no_browser:
            open_browser(server.server_port, args.data_dir)
        if args.self_test:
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
            tray.menu = pystray.Menu(
                pystray.MenuItem("Open soundbar controls", lambda: open_browser(server.server_port, args.data_dir), default=True),
                pystray.MenuItem("Exit", lambda icon, _item: icon.stop()))
            tray.run()
    except KeyboardInterrupt:
        pass
    except Exception as error:
        if os.name == "nt" and not args.no_browser:
            ctypes.windll.user32.MessageBoxW(None, str(error), "Soundbar Control", 0x10)
            return 1
        raise
    finally:
        if server:
            server.shutdown()
            server.server_close()
        if mutex:
            kernel.CloseHandle.argtypes = [ctypes.c_void_p]
            kernel.CloseHandle(mutex)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
