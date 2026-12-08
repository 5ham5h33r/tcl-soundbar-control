"""Window geometry and the limited local UI bridge."""
import ctypes
from ctypes import wintypes
import tempfile
from unittest.mock import patch
import http.client
import json
import os
import threading
import unittest

from desktop.app import Server
from desktop.windowing import WindowLayout, Placement, MonitorInfo, compact_bounds, expanded_bounds, expanded_placement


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

    def test_compact_docks_to_bottom_right_instead_of_centering_on_expanded_window(self):
        for work, dpi, expected_size in (
            ((0, 0, 2880, 1736), 192, (821, 1328)),
            ((0, 48, 1920, 1080), 96, (410, 664)),
            ((48, 0, 1920, 1080), 120, (513, 830)),
            ((-2560, -1440, 0, -48), 144, (616, 996)),
            ((0, 0, 320, 480), 192, (304, 464)),
        ):
            with self.subTest(work=work, dpi=dpi):
                bounds = compact_bounds(work, (work[0], work[1], work[0] + 100, work[1] + 100), dpi)
                x, y, width, height = bounds
                self.assertEqual((width, height), expected_size)
                margin = round(4 * dpi / 96)
                self.assertEqual(work[2] - x - width, margin)
                self.assertEqual(work[3] - y - height, margin)
                self.assertEqual(bounds, compact_bounds(work, work, dpi))
                self.assertGreaterEqual(x, work[0])
                self.assertGreaterEqual(y, work[1])


class WindowActionTests(unittest.TestCase):
    def test_explicit_resize_waits_for_owned_window_registration(self):
        with tempfile.TemporaryDirectory() as directory:
            lookup = iter([None, None, 123])
            layout = WindowLayout(directory, lambda: next(lookup))
            with patch('desktop.windowing.time.sleep') as sleep:
                self.assertEqual(layout._wait_for_window(), 123)
                self.assertEqual(sleep.call_count, 2)

    def test_missing_window_has_bounded_wait_and_honest_error(self):
        with tempfile.TemporaryDirectory() as directory:
            layout = WindowLayout(directory, lambda: None)
            with self.assertRaisesRegex(RuntimeError, 'unavailable'):
                layout._wait_for_window(timeout=0)

    def test_expand_ignores_empty_corrupt_and_compact_saved_sizes(self):
        for value in (None, 3, '', 'bad', '00' * 200):
            self.assertIsNone(expanded_placement(value))
        placement = Placement(length=ctypes.sizeof(Placement), showCmd=1,
                              rcNormalPosition=wintypes.RECT(10, 10, 831, 1425))
        self.assertIsNone(expanded_placement(bytes(placement).hex(), 192))
        placement.rcNormalPosition.right = 2210
        restored = expanded_placement(bytes(placement).hex(), 192)
        self.assertEqual(restored.rcNormalPosition.right, 2210)
        placement.showCmd = 3
        placement.rcNormalPosition.right = 831
        self.assertEqual(expanded_placement(bytes(placement).hex(), 192).showCmd, 3)

    def test_expanded_default_scales_and_fits_available_screen(self):
        self.assertEqual(expanded_bounds((0, 0, 3000, 2000), (0, 0, 3000, 2000), 96)[2:], (1100, 760))
        self.assertEqual(expanded_bounds((0, 0, 6000, 4000), (0, 0, 6000, 4000), 192)[2:], (2200, 1520))
        for work, dpi in (((0, 40, 1024, 700), 192), ((-1920, 0, 0, 1040), 144)):
            x, y, width, height = expanded_bounds(work, work, dpi)
            self.assertGreater(width, 0)
            self.assertGreater(height, 0)
            self.assertGreaterEqual(x, work[0])
            self.assertGreaterEqual(y, work[1])
            self.assertLessEqual(x + width, work[2])
            self.assertLessEqual(y + height, work[3])


@unittest.skipUnless(os.name == "nt", "Native Windows placement")
class NativeWindowLayoutTests(unittest.TestCase):
    def test_compact_docks_and_expand_restores_normal_and_maximized_placement(self):
        user = ctypes.WinDLL("user32", use_last_error=True)
        user.SetThreadDpiAwarenessContext.argtypes = [ctypes.c_void_p]
        user.SetThreadDpiAwarenessContext.restype = ctypes.c_void_p
        user.CreateWindowExW.argtypes = [wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD,
                                        ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                                        wintypes.HWND, wintypes.HMENU, wintypes.HINSTANCE, ctypes.c_void_p]
        user.CreateWindowExW.restype = wintypes.HWND
        user.DestroyWindow.argtypes = [wintypes.HWND]
        user.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
        user.GetWindowPlacement.argtypes = [wintypes.HWND, ctypes.POINTER(Placement)]
        user.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
        user.MonitorFromWindow.argtypes = [wintypes.HWND, wintypes.DWORD]
        user.MonitorFromWindow.restype = wintypes.HANDLE
        user.GetMonitorInfoW.argtypes = [wintypes.HANDLE, ctypes.POINTER(MonitorInfo)]
        user.GetDpiForWindow.argtypes = [wintypes.HWND]
        user.GetDpiForWindow.restype = wintypes.UINT
        previous = user.SetThreadDpiAwarenessContext(ctypes.c_void_p(-4))
        window = user.CreateWindowExW(0x80, "STATIC", "Soundbar compact docking test", 0x00CF0000,
                                     100, 100, 1500, 900, None, None, None, None)
        self.assertTrue(window)
        try:
            for maximized in (False, True):
                user.ShowWindow(window, 3 if maximized else 9)
                original = Placement(length=ctypes.sizeof(Placement))
                self.assertTrue(user.GetWindowPlacement(window, ctypes.byref(original)))
                info = MonitorInfo(cbSize=ctypes.sizeof(MonitorInfo))
                self.assertTrue(user.GetMonitorInfoW(user.MonitorFromWindow(window, 2), ctypes.byref(info)))
                work = tuple(getattr(info.rcWork, k) for k in ("left", "top", "right", "bottom"))
                with tempfile.TemporaryDirectory() as directory:
                    layout = WindowLayout(directory, lambda: window)
                    layout("compact")
                    rect = wintypes.RECT()
                    self.assertTrue(user.GetWindowRect(window, ctypes.byref(rect)))
                    bounds = (rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top)
                    self.assertEqual(bounds, compact_bounds(work, work, user.GetDpiForWindow(window) or 96))
                    layout("auto")
                    restored = Placement(length=ctypes.sizeof(Placement))
                    self.assertTrue(user.GetWindowPlacement(window, ctypes.byref(restored)))
                    self.assertEqual(restored.showCmd, 3 if maximized else 1)
                    self.assertEqual(tuple(getattr(restored.rcNormalPosition, k) for k in ("left", "top", "right", "bottom")),
                                     tuple(getattr(original.rcNormalPosition, k) for k in ("left", "top", "right", "bottom")))
        finally:
            user.DestroyWindow(window)
            if previous:
                user.SetThreadDpiAwarenessContext(previous)


if __name__ == "__main__":
    unittest.main()
