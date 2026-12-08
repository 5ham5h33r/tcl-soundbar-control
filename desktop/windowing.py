"""Resize only the launcher's own browser app window; never touch audio devices."""
import ctypes
from ctypes import wintypes
import json
import os
from pathlib import Path
import threading
import time


class Placement(ctypes.Structure):
    _fields_ = [("length", wintypes.UINT), ("flags", wintypes.UINT),
                ("showCmd", wintypes.UINT), ("ptMinPosition", wintypes.POINT),
                ("ptMaxPosition", wintypes.POINT), ("rcNormalPosition", wintypes.RECT)]


class MonitorInfo(ctypes.Structure):
    _fields_ = [("cbSize", wintypes.DWORD), ("rcMonitor", wintypes.RECT),
                ("rcWork", wintypes.RECT), ("dwFlags", wintypes.DWORD)]


def compact_bounds(work, current, dpi=96):
    """Dock a phone window at the current monitor's bottom-right work-area edge."""
    left, top, right, bottom = work
    scale = dpi / 96
    margin = min(round(4 * scale), max(0, (right - left - 1) // 2),
                 max(0, (bottom - top - 1) // 2))
    # Retain the G-Helper reference width. The 664-DIP height adds only 24 DIPs for Now Playing
    # while keeping the existing width and readable controls.
    width = min(round(821 * dpi / 192), right - left - 2 * margin)
    height = min(round(1328 * dpi / 192), bottom - top - 2 * margin)
    return right - width - margin, bottom - height - margin, width, height


def expanded_bounds(work, current, dpi=96):
    """A useful wide default when there is no previous expanded placement."""
    left, top, right, bottom = work
    margin = min(round(12 * dpi / 96), max(0, (right - left - 1) // 2),
                 max(0, (bottom - top - 1) // 2))
    width = min(round(1100 * dpi / 96), right - left - 2 * margin)
    height = min(round(760 * dpi / 96), bottom - top - 2 * margin)
    x = max(left + margin, min(round((current[0] + current[2] - width) / 2), right - width - margin))
    y = max(top + margin, min(round((current[1] + current[3] - height) / 2), bottom - height - margin))
    return x, y, width, height


def expanded_placement(value, dpi=96):
    """Ignore corrupt or phone-sized saved placements; keep real user window sizes."""
    try:
        raw = bytes.fromhex(value)
        if len(raw) != ctypes.sizeof(Placement):
            return None
        normal = Placement.from_buffer_copy(raw)
        rect = normal.rcNormalPosition
        if normal.length != ctypes.sizeof(Placement) or rect.bottom <= rect.top:
            return None
        if normal.showCmd != 3 and rect.right - rect.left <= 520 * dpi / 96:
            return None
        normal.showCmd = 3 if normal.showCmd == 3 else 1
        normal.flags = 0
        return normal
    except (ValueError, TypeError):
        return None


class WindowLayout:
    def __init__(self, data_dir, find_window):
        self.file = Path(data_dir) / "window-layout.json"
        self.find_window = find_window
        self.lock = threading.Lock()

    def _wait_for_window(self, timeout=3):
        deadline = time.monotonic() + timeout
        while True:
            window = self.find_window()
            if window:
                return window
            if time.monotonic() >= deadline:
                raise RuntimeError("The app window is unavailable. Try resizing it again.")
            time.sleep(.05)

    def __call__(self, mode):
        if mode not in ("compact", "auto"):
            raise ValueError("Unknown window layout.")
        if os.name != "nt":
            raise RuntimeError("Window resizing is available in the Windows app.")
        with self.lock:
            window = self._wait_for_window()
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
        rect = wintypes.RECT()
        info = MonitorInfo(cbSize=ctypes.sizeof(MonitorInfo))
        monitor = user.MonitorFromWindow(window, 2)
        if not user.GetWindowRect(window, ctypes.byref(rect)) or not user.GetMonitorInfoW(monitor, ctypes.byref(info)):
            raise RuntimeError("Could not read the app's screen area.")
        dpi = user.GetDpiForWindow(window) or 96
        work = tuple(getattr(info.rcWork, k) for k in ("left", "top", "right", "bottom"))
        current = tuple(getattr(rect, k) for k in ("left", "top", "right", "bottom"))
        if mode == "compact":
            # Tray opens may already be small. Never overwrite a useful wide placement with that.
            if expanded_placement(bytes(placement).hex(), dpi):
                saved["normal"] = bytes(placement).hex()
            bounds = compact_bounds(work, current, dpi)
        else:
            normal = expanded_placement(saved.get("normal"), dpi)
            if normal:
                if not user.SetWindowPlacement(window, ctypes.byref(normal)):
                    raise RuntimeError("Windows could not restore the app window.")
                bounds = None
            else:
                bounds = expanded_bounds(work, current, dpi)
        if bounds:
            user.ShowWindow(window, 9)
            if not user.SetWindowPos(window, None, *bounds, 0x0014):
                raise RuntimeError("Windows could not resize the app window.")
        saved["mode"] = mode
        self.file.write_text(json.dumps(saved), encoding="utf-8")
        return dict(mode=mode)
