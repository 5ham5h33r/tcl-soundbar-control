"""Close-to-tray owns the frame and preserves the existing browser child."""
import ctypes
from ctypes import wintypes
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import threading
import time
import unittest
from unittest.mock import Mock, patch

from desktop.app import _record_server, _find_app_window
from desktop.window_host import WindowHost, api, find_host, EXIT_MESSAGE
from desktop.tray_popup import NativePopup


class ClosePolicyTests(unittest.TestCase):
    def test_x_hides_without_detaching_or_destroying_renderer(self):
        host = WindowHost(123)
        host.user = Mock()
        host._detach = Mock()
        self.assertEqual(host._message(456, 0x0010, 0, 0), 0)
        host.user.ShowWindow.assert_called_once_with(456, 0)
        host._detach.assert_not_called()
        host.user.DestroyWindow.assert_not_called()

    def test_taskbar_minimize_hides_without_destroying_renderer(self):
        for message, wparam in ((0x0112, 0xF020), (0x0005, 1)):
            host = WindowHost(123)
            host.user = Mock()
            host._detach = Mock()
            self.assertEqual(host._message(456, message, wparam, 0), 0)
            host.user.ShowWindow.assert_called_once_with(456, 0)
            host._detach.assert_not_called()
            host.user.DestroyWindow.assert_not_called()

    def test_exit_detaches_and_closes_renderer_then_destroys_frame(self):
        host = WindowHost(123)
        host.user = Mock()
        host._detach = Mock()
        self.assertEqual(host._message(456, EXIT_MESSAGE, 0, 0), 0)
        host._detach.assert_called_once_with(close=True)
        host.user.DestroyWindow.assert_called_once_with(456)

    def test_new_server_keeps_live_browser_root_and_discards_old_frame(self):
        with TemporaryDirectory() as directory:
            file = Path(directory) / 'instance.json'
            file.write_text(json.dumps(dict(port=4174, browserPid=123, hostWindow=456, hostPid=789)))
            with patch('desktop.app._browser_process_alive', return_value=True):
                _record_server(directory, 4175)
            self.assertEqual(json.loads(file.read_text()), dict(port=4175, browserPid=123))
            with patch('desktop.app._browser_process_alive', return_value=False):
                _record_server(directory, 4176)
            self.assertEqual(json.loads(file.read_text()), dict(port=4176))


@unittest.skipUnless(os.name == 'nt', 'Native Windows frame')
class NativeHostTests(unittest.TestCase):
    def test_real_frame_x_hides_same_child_and_exit_disposes_it(self):
        user, kernel = api()
        ready = threading.Event()
        child_info = {}
        def child_loop():
            previous = user.SetThreadDpiAwarenessContext(ctypes.c_void_p(-4))
            user.CreateWindowExW.argtypes = [wintypes.DWORD,wintypes.LPCWSTR,wintypes.LPCWSTR,wintypes.DWORD,
                                            ctypes.c_int,ctypes.c_int,ctypes.c_int,ctypes.c_int,
                                            wintypes.HWND,wintypes.HMENU,wintypes.HINSTANCE,ctypes.c_void_p]
            user.CreateWindowExW.restype = wintypes.HWND
            kernel.GetCurrentThreadId.restype = wintypes.DWORD
            child_info['thread'] = kernel.GetCurrentThreadId()
            child_info['window'] = user.CreateWindowExW(0, 'STATIC', 'Isolated renderer test', 0x00CF0000,
                                                        100, 100, 800, 600, None, None, None, None)
            ready.set()
            msg = wintypes.MSG()
            while user.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
                user.TranslateMessage(ctypes.byref(msg))
                user.DispatchMessageW(ctypes.byref(msg))
            if user.IsWindow(child_info['window']):
                user.DestroyWindow(child_info['window'])
            if previous:
                user.SetThreadDpiAwarenessContext(previous)
        child_thread = threading.Thread(target=child_loop, daemon=True)
        child_thread.start()
        self.assertTrue(ready.wait(3))
        host = None
        try:
            child = child_info['window']
            self.assertTrue(child)
            with TemporaryDirectory() as directory:
                file = Path(directory) / 'instance.json'
                file.write_text(json.dumps(dict(port=4174)))
                host = WindowHost(child, directory)
                frame = host.start()
                self.assertEqual(find_host(directory), frame)
                self.assertEqual(user.GetParent(child), frame)
                native = NativePopup()
                native.show(frame)
                self.assertTrue(native.visible(frame))
                user.PostMessageW(frame, 0x0010, 0, 0)
                deadline = time.monotonic() + 2
                while native.visible(frame) and time.monotonic() < deadline:
                    time.sleep(.01)
                self.assertFalse(native.visible(frame))
                self.assertTrue(user.IsWindow(child))
                self.assertEqual(user.GetParent(child), frame)
                self.assertEqual(_find_app_window(directory, include_hidden=True), frame)
                self.assertIsNone(_find_app_window(directory))
                native.show(frame)
                self.assertEqual(user.GetParent(child), frame)
                for message, wparam in ((0x0112, 0xF020), (None, None)):
                    if message is None:
                        user.ShowWindow(frame, 6)
                    else:
                        user.PostMessageW(frame, message, wparam, 0)
                    deadline = time.monotonic() + 2
                    while native.visible(frame) and time.monotonic() < deadline:
                        time.sleep(.01)
                    self.assertFalse(user.IsWindowVisible(frame))
                    self.assertTrue(user.IsWindow(child))
                    self.assertEqual(user.GetParent(child), frame)
                    native.show(frame)
                record = json.loads(file.read_text())
                file.write_text(json.dumps(record | {'hostPid': os.getpid() + 1}))
                self.assertIsNone(find_host(directory))
                file.write_text(json.dumps(record))
                native.close(frame)
                host.thread.join(3)
                self.assertFalse(host.thread.is_alive())
                self.assertFalse(user.IsWindow(frame))
                self.assertIsNone(find_host(directory))
                deadline = time.monotonic() + 2
                while user.IsWindow(child) and time.monotonic() < deadline:
                    time.sleep(.01)
                self.assertFalse(user.IsWindow(child))
        finally:
            if host and host.window and user.IsWindow(host.window):
                user.PostMessageW(host.window, EXIT_MESSAGE, 0, 0)
                host.thread.join(3)
            user.PostThreadMessageW(child_info['thread'], 0x0012, 0, 0)
            child_thread.join(3)


if __name__ == '__main__':
    unittest.main()
