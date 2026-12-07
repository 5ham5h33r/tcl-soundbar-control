"""Show or hide the existing controls window without reloading its Bluetooth page."""
import ctypes
from ctypes import wintypes
import threading
import time

from desktop.windowing import MonitorInfo, compact_bounds


def popup_bounds(work, dpi=96):
    """Anchor a phone-sized panel inside the primary monitor's taskbar work area."""
    x, y, width, height = compact_bounds(work, work, dpi)
    margin = min(round(12 * dpi / 96), max(0, (work[2] - work[0] - 1) // 2),
                 max(0, (work[3] - work[1] - 1) // 2))
    return work[2] - width - margin, work[3] - height - margin, width, height


class NativePopup:
    def __init__(self):
        self.user = user = ctypes.WinDLL("user32", use_last_error=True)
        user.IsWindowVisible.argtypes = [wintypes.HWND]
        user.IsIconic.argtypes = [wintypes.HWND]
        user.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
        user.SetForegroundWindow.argtypes = [wintypes.HWND]
        user.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
        user.MonitorFromWindow.argtypes = [wintypes.HWND, wintypes.DWORD]
        user.MonitorFromWindow.restype = wintypes.HANDLE
        user.GetMonitorInfoW.argtypes = [wintypes.HANDLE, ctypes.POINTER(MonitorInfo)]
        user.GetDpiForWindow.argtypes = [wintypes.HWND]
        user.GetDpiForWindow.restype = wintypes.UINT
        user.GetDpiForSystem.restype = wintypes.UINT
        user.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int,
                                     ctypes.c_int, ctypes.c_int, wintypes.UINT]
        user.SetThreadDpiAwarenessContext.argtypes = [ctypes.c_void_p]
        user.SetThreadDpiAwarenessContext.restype = ctypes.c_void_p

    def visible(self, window):
        return bool(self.user.IsWindowVisible(window) and not self.user.IsIconic(window))

    def hide(self, window):
        self.user.ShowWindow(window, 0)

    def close(self, window):
        self.user.PostMessageW(window, 0x0010, 0, 0)

    def show(self, window):
        user = self.user
        previous_dpi = user.SetThreadDpiAwarenessContext(ctypes.c_void_p(-4))
        try:
            monitor = user.MonitorFromWindow(None, 1)  # MONITOR_DEFAULTTOPRIMARY
            info = MonitorInfo(cbSize=ctypes.sizeof(MonitorInfo))
            if not user.GetMonitorInfoW(monitor, ctypes.byref(info)):
                raise RuntimeError("Windows could not find the taskbar's screen area.")
            work = tuple(getattr(info.rcWork, k) for k in ("left", "top", "right", "bottom"))
            user.ShowWindow(window, 9)  # Restore a minimized/maximized controls window.
            # Move to the target monitor before asking the browser for its current DPI.
            # A second pass handles a window arriving from a differently scaled screen.
            for dpi in (user.GetDpiForSystem() or 96, None):
                bounds = popup_bounds(work, dpi or user.GetDpiForWindow(window) or 96)
                if not user.SetWindowPos(window, None, *bounds, 0x0014):
                    raise RuntimeError("Windows could not position the soundbar controls.")
            user.SetForegroundWindow(window)
        finally:
            if previous_dpi:
                user.SetThreadDpiAwarenessContext(previous_dpi)


class TrayPopup:
    """Keep browser startup off the tray message loop and coalesce repeat clicks."""
    def __init__(self, find_window, launch, native=None, on_error=None):
        self.find_window = find_window
        self.launch = launch
        self.native = native
        self.on_error = on_error or (lambda error: None)
        self.lock = threading.Lock()
        self.stopped = threading.Event()
        self.worker = None

    def show(self):
        self._request("show")

    def toggle(self):
        self._request("toggle")

    def hide(self):
        self._request("hide")

    def _request(self, action):
        if self.stopped.is_set() or not self.lock.acquire(blocking=False):
            return
        def work():
            try:
                self._perform(action)
            except Exception as error:
                if not self.stopped.is_set():
                    self.on_error(str(error))
            finally:
                self.lock.release()
        self.worker = threading.Thread(target=work, daemon=True, name="Soundbar controls window")
        self.worker.start()

    def _perform(self, action):
        if self.stopped.is_set():
            return
        if self.native is None:
            self.native = NativePopup()
        window = self.find_window()
        if action == "hide" or (action == "toggle" and window and self.native.visible(window)):
            if window:
                self.native.hide(window)
            return
        if not window:
            self.launch()
            deadline = time.monotonic() + 12
            while not self.stopped.is_set():
                window = self.find_window()
                if window:
                    break
                if time.monotonic() >= deadline:
                    raise RuntimeError("The controls window did not open. Right-click the tray icon and choose Open soundbar controls to retry.")
                self.stopped.wait(.1)
        if not self.stopped.is_set() and window:
            self.native.show(window)

    def stop(self, close_window=True):
        self.stopped.set()
        if self.worker and self.worker is not threading.current_thread():
            self.worker.join(timeout=2)
        if close_window and self.native:
            window = self.find_window()
            if window:
                self.native.close(window)


def tray_menu(pystray, popup, exit_app):
    return pystray.Menu(
        pystray.MenuItem("Show / hide controls", lambda: popup.toggle(), default=True, visible=False),
        pystray.MenuItem("Open soundbar controls", lambda: popup.show()),
        pystray.MenuItem("Hide controls", lambda: popup.hide()),
        pystray.MenuItem("Exit", exit_app))
