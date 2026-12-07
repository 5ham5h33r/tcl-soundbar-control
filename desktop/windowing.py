"""Resize only the launcher's own browser app window; never touch audio devices."""
import ctypes
from ctypes import wintypes
import json
import os
from pathlib import Path
import threading


class Placement(ctypes.Structure):
    _fields_ = [("length", wintypes.UINT), ("flags", wintypes.UINT),
                ("showCmd", wintypes.UINT), ("ptMinPosition", wintypes.POINT),
                ("ptMaxPosition", wintypes.POINT), ("rcNormalPosition", wintypes.RECT)]


class MonitorInfo(ctypes.Structure):
    _fields_ = [("cbSize", wintypes.DWORD), ("rcMonitor", wintypes.RECT),
                ("rcWork", wintypes.RECT), ("dwFlags", wintypes.DWORD)]


def compact_bounds(work, current, dpi=96):
    """Return a centered phone window inside the current monitor's work area."""
    left, top, right, bottom = work
    scale = dpi / 96
    margin = min(round(12 * scale), max(0, (right - left - 1) // 2),
                 max(0, (bottom - top - 1) // 2))
    # G-Helper outer window measured at 200% scaling: 821 x 1415 physical pixels.
    width = min(round(821 * dpi / 192), right - left - 2 * margin)
    height = min(round(1415 * dpi / 192), bottom - top - 2 * margin)
    x = max(left + margin, min(round((current[0] + current[2] - width) / 2), right - width - margin))
    y = max(top + margin, min(round((current[1] + current[3] - height) / 2), bottom - height - margin))
    return x, y, width, height


class WindowLayout:
    def __init__(self, data_dir, find_window):
        self.file = Path(data_dir) / "window-layout.json"
        self.find_window = find_window
        self.lock = threading.Lock()

    def __call__(self, mode):
        if mode not in ("compact", "auto"):
            raise ValueError("Unknown window layout.")
        if os.name != "nt":
            raise RuntimeError("Window resizing is available in the Windows app.")
        with self.lock:
            window = self.find_window()
            if not window:
                raise RuntimeError("The app window is not ready. Try Compact again.")
            user = ctypes.WinDLL("user32", use_last_error=True)
            user.SetThreadDpiAwarenessContext.argtypes = [ctypes.c_void_p]
            user.SetThreadDpiAwarenessContext.restype = ctypes.c_void_p
            previous_dpi = user.SetThreadDpiAwarenessContext(ctypes.c_void_p(-4))
            try:
                return self._apply(user, window, mode)
            finally:
                if previous_dpi:
                    user.SetThreadDpiAwarenessContext(previous_dpi)

    def _apply(self, user, window, mode):
        user.GetWindowPlacement.argtypes = [wintypes.HWND, ctypes.POINTER(Placement)]
        user.SetWindowPlacement.argtypes = [wintypes.HWND, ctypes.POINTER(Placement)]
        user.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
        user.MonitorFromWindow.argtypes = [wintypes.HWND, wintypes.DWORD]
        user.MonitorFromWindow.restype = wintypes.HANDLE
        user.GetMonitorInfoW.argtypes = [wintypes.HANDLE, ctypes.POINTER(MonitorInfo)]
        user.GetDpiForWindow.argtypes = [wintypes.HWND]
        user.GetDpiForWindow.restype = wintypes.UINT
        user.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
        user.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int,
                                      ctypes.c_int, ctypes.c_int, wintypes.UINT]
        try:
            saved = json.loads(self.file.read_text(encoding="utf-8"))
            if not isinstance(saved, dict):
                saved = {}
        except (OSError, ValueError):
            saved = {}
        placement = Placement(length=ctypes.sizeof(Placement))
        if not user.GetWindowPlacement(window, ctypes.byref(placement)):
            raise RuntimeError("Could not read the app window size.")
        if mode == "compact":
            if saved.get("mode") != "compact" or "normal" not in saved:
                saved["normal"] = bytes(placement).hex()
            rect = wintypes.RECT()
            info = MonitorInfo(cbSize=ctypes.sizeof(MonitorInfo))
            monitor = user.MonitorFromWindow(window, 2)
            if not user.GetWindowRect(window, ctypes.byref(rect)) or not user.GetMonitorInfoW(monitor, ctypes.byref(info)):
                raise RuntimeError("Could not read the app's screen area.")
            bounds = compact_bounds(tuple(getattr(info.rcWork, k) for k in ("left", "top", "right", "bottom")),
                                    tuple(getattr(rect, k) for k in ("left", "top", "right", "bottom")),
                                    user.GetDpiForWindow(window) or 96)
            user.ShowWindow(window, 9)
            if not user.SetWindowPos(window, None, *bounds, 0x0014):
                raise RuntimeError("Windows could not resize the app window.")
        elif saved.get("mode") == "compact" and "normal" in saved:
            try:
                normal = Placement.from_buffer_copy(bytes.fromhex(saved["normal"]))
                if normal.length != ctypes.sizeof(Placement):
                    raise ValueError()
                normal.showCmd = 3 if normal.showCmd == 3 else 1
                normal.flags = 0
            except (ValueError, TypeError):
                raise RuntimeError("The previous window size could not be restored. Resize the window manually.") from None
            if not user.SetWindowPlacement(window, ctypes.byref(normal)):
                raise RuntimeError("Windows could not restore the app window.")
        saved["mode"] = mode
        self.file.write_text(json.dumps(saved), encoding="utf-8")
        return dict(mode=mode)
