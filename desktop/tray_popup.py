"""Show or hide the existing controls window without reloading its Bluetooth page."""
import ctypes
from ctypes import wintypes
import threading
import time

from desktop.windowing import MonitorInfo, compact_bounds
from desktop.window_host import EXIT_MESSAGE, is_host


def popup_bounds(work, dpi=96):
    """Anchor a phone-sized panel inside the primary monitor's taskbar work area."""
    x, y, width, height = compact_bounds(work, work, dpi)
    margin = min(round(4 * dpi / 96), max(0, (work[2] - work[0] - 1) // 2),
                 max(0, (work[3] - work[1] - 1) // 2))
    return work[2] - width - margin, work[3] - height - margin, width, height


class NativePopup:
    def __init__(self):
        self.user = user = ctypes.WinDLL("user32", use_last_error=True)
        user.IsWindowVisible.argtypes = [wintypes.HWND]
        user.IsIconic.argtypes = [wintypes.HWND]
        user.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
        user.SetForegroundWindow.argtypes = [wintypes.HWND]
        user.SetForegroundWindow.restype = wintypes.BOOL
        user.GetForegroundWindow.restype = wintypes.HWND
        user.GetClientRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
        user.ClientToScreen.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.POINT)]
        user.WindowFromPoint.argtypes = [wintypes.POINT]
        user.WindowFromPoint.restype = wintypes.HWND
        user.GetAncestor.argtypes = [wintypes.HWND, wintypes.UINT]
        user.GetAncestor.restype = wintypes.HWND
        user.IsWindow.argtypes = [wintypes.HWND]
        user.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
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

    def active(self, window):
        if not self.visible(window):
            return False
        foreground = self.user.GetForegroundWindow()
        return bool(foreground and (foreground == window
                    or self.user.GetAncestor(foreground, 2) == window
                    or self.user.GetAncestor(foreground, 3) == window))

    def uncovered(self, window):
        """A visible panel can be dismissed even when the tray has taken focus."""
        if not self.visible(window):
            return False
        user = self.user
        previous = user.SetThreadDpiAwarenessContext(ctypes.c_void_p(-4))
        try:
            rect = wintypes.RECT()
            origin = wintypes.POINT()
            if not user.GetClientRect(window, ctypes.byref(rect)) or not user.ClientToScreen(window, ctypes.byref(origin)):
                return self.active(window)
            width, height = rect.right, rect.bottom
            if width <= 0 or height <= 0:
                return False
            inset = max(1, min(round(24 * (user.GetDpiForWindow(window) or 96) / 96), width // 4, height // 4))
            # Avoid the tray tooltip/footer and invisible resize borders. Test
            # two upper content points and the center against the real z-order.
            for x, y in ((inset, inset), (width - inset - 1, inset), (width // 2, height // 2)):
                hit = user.WindowFromPoint(wintypes.POINT(origin.x + x, origin.y + y))
                if not hit or not (hit == window or user.GetAncestor(hit, 2) == window
                                   or user.GetAncestor(hit, 3) == window):
                    return False
            return True
        finally:
            if previous:
                user.SetThreadDpiAwarenessContext(previous)

    def hide(self, window):
        self.user.ShowWindow(window, 0)

    def set_topmost(self, window, enabled):
        # HWND_TOPMOST / HWND_NOTOPMOST; preserve size, position, visibility and focus.
        if not self.user.SetWindowPos(window, -1 if enabled else -2, 0, 0, 0, 0, 0x0213):
            raise RuntimeError("Windows could not change Always on top. Try again.")

    def close(self, window):
        # The app-owned frame deliberately hides on WM_CLOSE. Exit must instead
        # request disposal of that frame and its existing browser renderer.
        self.user.PostMessageW(window, EXIT_MESSAGE if is_host(window, self.user) else 0x0010, 0, 0)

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
                # HWND_TOP raises a covered normal window without making it
                # always-on-top. Foreground activation is requested separately.
                if not user.SetWindowPos(window, None, *bounds, 0x0050):
                    raise RuntimeError("Windows could not position the soundbar controls.")
            activated = bool(user.SetForegroundWindow(window))
            return activated or self.active(window)
        finally:
            if previous_dpi:
                user.SetThreadDpiAwarenessContext(previous_dpi)


class TrayPopup:
    """Keep browser startup off the tray message loop and coalesce repeat clicks."""
    def __init__(self, find_window, launch, native=None, on_error=None, always_on_top=None):
        self.find_window = find_window
        self.launch = launch
        self.native = native
        self.on_error = on_error or (lambda error: None)
        self.always_on_top = always_on_top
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
        try:
            if self.native is None:
                self.native = NativePopup()
            if action == "toggle":
                # The tray itself can take foreground focus. Sample whether the
                # panel is actually exposed before dispatch: visible/exposed
                # toggles hidden, while a covered or minimized panel is shown.
                window = self.find_window()
                action = "hide" if window and self.native.uncovered(window) else "show"
        except Exception as error:
            self.lock.release()
            self.on_error(str(error))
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
        if action == "hide" or (action == "toggle" and window and self.native.uncovered(window)):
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
            if self.always_on_top is not None:
                self.always_on_top.apply(window)
            if self.native.show(window) is False:
                self.on_error("Windows showed the controls without keyboard focus. Click the controls to activate them.")

    def stop(self, close_window=True):
        self.stopped.set()
        if self.worker and self.worker is not threading.current_thread():
            self.worker.join(timeout=2)
        if close_window and self.native:
            window = self.find_window()
            if window:
                self.native.close(window)


def tray_menu(pystray, popup, exit_app, startup=None, always_on_top=None):
    items = [
        pystray.MenuItem("Show / hide controls", lambda: popup.toggle(), default=True, visible=False),
        pystray.MenuItem("Open soundbar controls", lambda: popup.show()),
        pystray.MenuItem("Hide controls", lambda: popup.hide()),
    ]
    options = []
    if always_on_top is not None:
        def toggle_topmost(icon, _item):
            try:
                always_on_top.set_enabled(not always_on_top.is_enabled())
                icon.update_menu()
            except (OSError, RuntimeError, ValueError) as error:
                icon.notify("Could not change Always on top: " + str(error), "Soundbar controls")
        options.append(pystray.MenuItem("Always on top", toggle_topmost,
                                        checked=lambda _item: always_on_top.is_enabled()))
    if startup is not None:
        def toggle_startup(icon, _item):
            try:
                startup.set_enabled(not startup.is_enabled())
                icon.update_menu()
            except (OSError, RuntimeError, ValueError) as error:
                icon.notify("Could not change Windows startup: " + str(error), "Soundbar controls")
        options.append(pystray.MenuItem("Run at Windows startup", toggle_startup,
                                        checked=lambda _item: startup.is_enabled(), enabled=startup.available))
    if options:
        items.extend([pystray.Menu.SEPARATOR, *options, pystray.Menu.SEPARATOR])
    items.append(pystray.MenuItem("Exit", exit_app))
    return pystray.Menu(*items)
