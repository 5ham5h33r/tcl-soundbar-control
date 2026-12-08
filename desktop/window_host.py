"""An app-owned Windows frame: closing hides the existing browser renderer."""
import ctypes
from ctypes import wintypes
import json
import os
from pathlib import Path
import sys
import threading
import uuid

HOST_CLASS = "TCLSoundbarWindow-"
EXIT_MESSAGE = 0x8000 + 71


def api():
    user = ctypes.WinDLL("user32", use_last_error=True)
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.GetModuleHandleW.argtypes = [wintypes.LPCWSTR]
    kernel.GetModuleHandleW.restype = wintypes.HMODULE
    signatures = {
        "IsWindow": ([wintypes.HWND], wintypes.BOOL),
        "GetParent": ([wintypes.HWND], wintypes.HWND),
        "SetParent": ([wintypes.HWND, wintypes.HWND], wintypes.HWND),
        "GetWindowLongPtrW": ([wintypes.HWND, ctypes.c_int], ctypes.c_ssize_t),
        "SetWindowLongPtrW": ([wintypes.HWND, ctypes.c_int, ctypes.c_ssize_t], ctypes.c_ssize_t),
        "GetWindowThreadProcessId": ([wintypes.HWND, ctypes.POINTER(wintypes.DWORD)], wintypes.DWORD),
        "GetClassNameW": ([wintypes.HWND, wintypes.LPWSTR, ctypes.c_int], ctypes.c_int),
        "GetWindowDpiAwarenessContext": ([wintypes.HWND], ctypes.c_void_p),
        "GetDpiForWindow": ([wintypes.HWND], wintypes.UINT),
        "SetThreadDpiAwarenessContext": ([ctypes.c_void_p], ctypes.c_void_p),
        "GetWindowRect": ([wintypes.HWND, ctypes.POINTER(wintypes.RECT)], wintypes.BOOL),
        "GetClientRect": ([wintypes.HWND, ctypes.POINTER(wintypes.RECT)], wintypes.BOOL),
        "MoveWindow": ([wintypes.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.BOOL], wintypes.BOOL),
        "ShowWindow": ([wintypes.HWND, ctypes.c_int], wintypes.BOOL),
        "SetFocus": ([wintypes.HWND], wintypes.HWND),
        "SetWindowPos": ([wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wintypes.UINT], wintypes.BOOL),
        "PostMessageW": ([wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM], wintypes.BOOL),
        "DefWindowProcW": ([wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM], ctypes.c_ssize_t),
        "DestroyWindow": ([wintypes.HWND], wintypes.BOOL),
        "SetTimer": ([wintypes.HWND, ctypes.c_size_t, wintypes.UINT, ctypes.c_void_p], ctypes.c_size_t),
    }
    for name, (args, result) in signatures.items():
        function = getattr(user, name)
        function.argtypes, function.restype = args, result
    return user, kernel


def is_host(window, user=None):
    if os.name != "nt" or not window:
        return False
    user = user or api()[0]
    name = ctypes.create_unicode_buffer(256)
    return bool(user.IsWindow(window) and user.GetClassNameW(window, name, len(name))
                and name.value.startswith(HOST_CLASS))


def find_host(data_dir):
    if os.name != "nt":
        return None
    try:
        record = json.loads((Path(data_dir) / "instance.json").read_text())
        window, pid = record["hostWindow"], record["hostPid"]
        if type(window) is not int or type(pid) is not int or pid <= 0:
            return None
        user, _ = api()
        owner = wintypes.DWORD()
        user.GetWindowThreadProcessId(window, ctypes.byref(owner))
        return window if owner.value == pid and is_host(window, user) else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


def renderer_insets(outer, rendered, dpi=96):
    """Measure Chrome's retained frame without treating a stale renderer as padding."""
    if outer[2] <= outer[0] or outer[3] <= outer[1] or rendered[2] <= rendered[0] or rendered[3] <= rendered[1]:
        return None
    values = (rendered[0] - outer[0], rendered[1] - outer[1],
              outer[2] - rendered[2], outer[3] - rendered[3])
    limits = (round(64 * dpi / 96), round(160 * dpi / 96),
              round(64 * dpi / 96), round(160 * dpi / 96))
    if any(value < -1 or value > limit for value, limit in zip(values, limits)):
        return None
    return tuple(max(0, value) for value in values)


def browser_child_bounds(width, height, insets=(0, 0, 0, 0)):
    """Place the whole browser behind the host border, keeping its native ownership."""
    left, top, right, bottom = insets
    return -left, -top, width + left + right, height + top + bottom


class WindowHost:
    def __init__(self, child, data_dir=None):
        self.child = child
        self.data_dir = Path(data_dir) if data_dir else None
        self.window = None
        self._child_bounds = None
        self._chrome_insets = None
        self._renderer_ready = False
        self.error = None
        self.ready = threading.Event()
        self.thread = threading.Thread(target=self._run, daemon=True, name="Soundbar window frame")

    def start(self):
        self.thread.start()
        if not self.ready.wait(10):
            raise RuntimeError("The soundbar window did not become ready.")
        if self.error:
            raise RuntimeError(str(self.error)) from self.error
        return self.window

    def _read_renderer_insets(self):
        user = self.user
        outer = wintypes.RECT()
        if not user.GetWindowRect(self.child, ctypes.byref(outer)):
            return None
        callback = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
        candidates = []
        @callback
        def visit(window, _parameter):
            if user.GetParent(window) != self.child:
                return True
            name = ctypes.create_unicode_buffer(128)
            user.GetClassNameW(window, name, len(name))
            if name.value != "Chrome_RenderWidgetHostHWND":
                return True
            # Check the renderer's own visible style. The host is deliberately
            # hidden during startup and tray hiding, making IsWindowVisible on
            # every descendant false even when this is the active web renderer.
            if not user.GetWindowLongPtrW(window, -16) & 0x10000000:
                return True
            rect = wintypes.RECT()
            if user.GetWindowRect(window, ctypes.byref(rect)):
                candidates.append((max(0, rect.right - rect.left) * max(0, rect.bottom - rect.top),
                                   (rect.left, rect.top, rect.right, rect.bottom)))
            return True
        user.EnumChildWindows.argtypes = [wintypes.HWND, callback, wintypes.LPARAM]
        user.EnumChildWindows.restype = wintypes.BOOL
        user.EnumChildWindows(self.child, visit, 0)
        if not candidates:
            return None
        rendered = max(candidates, key=lambda value: value[0])[1]
        return renderer_insets((outer.left, outer.top, outer.right, outer.bottom),
                               rendered, user.GetDpiForWindow(self.child) or 96)

    def _size_child(self, window):
        if not self.child or self.user.GetParent(self.child) != window:
            return
        rect = wintypes.RECT()
        if not self.user.GetClientRect(window, ctypes.byref(rect)) or rect.right <= 0 or rect.bottom <= 0:
            return
        measured = self._read_renderer_insets()
        self._renderer_ready = measured is not None
        if measured is not None:
            self._chrome_insets = measured
        bounds = browser_child_bounds(rect.right, rect.bottom, self._chrome_insets or (0, 0, 0, 0))
        if bounds != self._child_bounds:
            if self.user.MoveWindow(self.child, *bounds, True):
                self._child_bounds = bounds
            else:
                self._renderer_ready = False

    def _detach(self, close=False):
        user = self.user
        if self.child and user.IsWindow(self.child):
            user.ShowWindow(self.child, 0)
            user.SetParent(self.child, None)
            user.SetWindowLongPtrW(self.child, -16, self.original_style)
            user.SetWindowLongPtrW(self.child, -20, self.original_extended)
            if close:
                user.PostMessageW(self.child, 0x0010, 0, 0)
            else:
                user.ShowWindow(self.child, 9)
        self.child = None

    def _message(self, window, message, wparam, lparam):
        user = self.user
        if message == 0x0010:  # WM_CLOSE: X and Alt+F4 hide, never destroy the page.
            user.ShowWindow(window, 0)
            return 0
        if message == 0x0112 and (wparam & 0xFFF0) == 0xF020:  # Taskbar/title-bar minimize.
            user.ShowWindow(window, 0)
            return 0
        if message == 0x0005 and wparam == 1:  # Also catch direct SW_MINIMIZE calls.
            user.ShowWindow(window, 0)
            return 0
        if message == EXIT_MESSAGE:
            self._detach(close=True)
            user.DestroyWindow(window)
            return 0
        if message == 0x0005 and wparam != 1:  # WM_SIZE, except minimized.
            self._renderer_ready = False
            self._size_child(window)
            return 0
        if message == 0x0007 and self.child:  # WM_SETFOCUS
            user.SetFocus(self.child)
            return 0
        if message == 0x02E0:  # WM_DPICHANGED
            self._chrome_insets = None
            self._renderer_ready = False
            self._child_bounds = None
            rect = ctypes.cast(lparam, ctypes.POINTER(wintypes.RECT)).contents
            user.SetWindowPos(window, None, rect.left, rect.top,
                              rect.right - rect.left, rect.bottom - rect.top, 0x0014)
            return 0
        if message == 0x0113:
            if self.child and not user.IsWindow(self.child):
                user.DestroyWindow(window)  # Browser exited independently; next Open can relaunch.
            elif not self._renderer_ready:
                self._size_child(window)
            return 0
        if message == 0x0002:  # WM_DESTROY
            user.PostQuitMessage(0)
            return 0
        return user.DefWindowProcW(window, message, wparam, lparam)

    def _run(self):
        user, kernel = self.user, self.kernel = api()
        callback = ctypes.WINFUNCTYPE(ctypes.c_ssize_t, wintypes.HWND, wintypes.UINT,
                                     wintypes.WPARAM, wintypes.LPARAM)
        self.procedure = callback(self._message)
        class WindowClass(ctypes.Structure):
            _fields_ = [("style", wintypes.UINT), ("procedure", callback),
                        ("classExtra", ctypes.c_int), ("windowExtra", ctypes.c_int),
                        ("instance", wintypes.HINSTANCE), ("icon", wintypes.HANDLE),
                        ("cursor", wintypes.HANDLE), ("background", wintypes.HBRUSH),
                        ("menu", wintypes.LPCWSTR), ("name", wintypes.LPCWSTR)]
        user.RegisterClassW.argtypes = [ctypes.POINTER(WindowClass)]
        user.RegisterClassW.restype = wintypes.ATOM
        user.UnregisterClassW.argtypes = [wintypes.LPCWSTR, wintypes.HINSTANCE]
        user.CreateWindowExW.argtypes = [wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD,
                                        ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                                        wintypes.HWND, wintypes.HMENU, wintypes.HINSTANCE, ctypes.c_void_p]
        user.CreateWindowExW.restype = wintypes.HWND
        user.GetMessageW.argtypes = [ctypes.POINTER(wintypes.MSG), wintypes.HWND, wintypes.UINT, wintypes.UINT]
        user.TranslateMessage.argtypes = [ctypes.POINTER(wintypes.MSG)]
        user.DispatchMessageW.argtypes = [ctypes.POINTER(wintypes.MSG)]
        user.DispatchMessageW.restype = ctypes.c_ssize_t
        context = user.GetWindowDpiAwarenessContext(self.child)
        previous = user.SetThreadDpiAwarenessContext(context)
        instance = kernel.GetModuleHandleW(None)
        name = HOST_CLASS + uuid.uuid4().hex
        registered = False
        styled = False
        icons = []
        self.original_style = user.GetWindowLongPtrW(self.child, -16)
        self.original_extended = user.GetWindowLongPtrW(self.child, -20)
        try:
            definition = WindowClass(procedure=self.procedure, instance=instance, name=name)
            if not user.RegisterClassW(ctypes.byref(definition)):
                raise ctypes.WinError(ctypes.get_last_error())
            registered = True
            rect = wintypes.RECT()
            if not user.GetWindowRect(self.child, ctypes.byref(rect)):
                raise RuntimeError("Could not read the browser window.")
            self.window = user.CreateWindowExW(0, name, "TCL S55H - Soundbar control", 0x02CF0000,
                                               rect.left, rect.top, rect.right - rect.left,
                                               rect.bottom - rect.top, None, None, instance, None)
            if not self.window:
                raise ctypes.WinError(ctypes.get_last_error())
            # A matching DPI context avoids resetting Chrome's display awareness.
            styled = True
            user.ShowWindow(self.child, 0)
            style = (self.original_style & ~0x80CF0000) | 0x46000000  # WS_CHILD and clipping.
            user.SetWindowLongPtrW(self.child, -16, style)
            user.SetWindowLongPtrW(self.child, -20, self.original_extended & ~0x00040000)
            ctypes.set_last_error(0)
            user.SetParent(self.child, self.window)
            if user.GetParent(self.child) != self.window:
                raise RuntimeError("Windows could not attach the controls to their app window.")
            user.SetWindowPos(self.child, None, 0, 0, 0, 0, 0x0037)  # Apply frame-style changes.
            self._size_child(self.window)
            user.ShowWindow(self.child, 5)
            # Use the installed app icon and Windows' own dark-title-bar preference.
            if getattr(sys, "frozen", False):
                shell = ctypes.WinDLL("shell32")
                shell.ExtractIconExW.argtypes = [wintypes.LPCWSTR, ctypes.c_int,
                                                ctypes.POINTER(wintypes.HANDLE), ctypes.POINTER(wintypes.HANDLE), wintypes.UINT]
                large, small = wintypes.HANDLE(), wintypes.HANDLE()
                if shell.ExtractIconExW(sys.executable, 0, ctypes.byref(large), ctypes.byref(small), 1):
                    icons = list({handle for handle in (large.value, small.value) if handle})
                    user.SendMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
                    user.SendMessageW(self.window, 0x0080, 1, large.value or 0)
                    user.SendMessageW(self.window, 0x0080, 0, small.value or 0)
            try:
                import winreg
                with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize") as key:
                    dark = wintypes.BOOL(not winreg.QueryValueEx(key, "AppsUseLightTheme")[0])
                dwm = ctypes.WinDLL("dwmapi")
                dwm.DwmSetWindowAttribute.argtypes = [wintypes.HWND, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD]
                dwm.DwmSetWindowAttribute(self.window, 20, ctypes.byref(dark), ctypes.sizeof(dark))
            except OSError:
                pass
            if self.data_dir:
                file = self.data_dir / "instance.json"
                record = json.loads(file.read_text())
                record.update(hostWindow=self.window, hostPid=os.getpid())
                file.write_text(json.dumps(record))
            user.SetTimer(self.window, 1, 1000, None)
            self.ready.set()
            message = wintypes.MSG()
            while user.GetMessageW(ctypes.byref(message), None, 0, 0) > 0:
                user.TranslateMessage(ctypes.byref(message))
                user.DispatchMessageW(ctypes.byref(message))
        except Exception as error:
            self.error = error
            if styled:
                self._detach()
            if self.window and user.IsWindow(self.window):
                user.DestroyWindow(self.window)
        finally:
            self.ready.set()
            if registered:
                user.UnregisterClassW(name, instance)
            user.DestroyIcon.argtypes = [wintypes.HANDLE]
            for icon in icons:
                user.DestroyIcon(icon)
            if previous:
                user.SetThreadDpiAwarenessContext(previous)
