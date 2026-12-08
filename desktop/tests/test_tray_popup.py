"""Tray reuse, non-blocking startup, native visibility and taskbar-safe placement."""
import ctypes
from ctypes import wintypes
import os
import threading
import unittest
from unittest.mock import Mock, patch

from desktop.tray_popup import NativePopup, TrayPopup, popup_bounds, tray_menu
from desktop.app import _find_browser_window
from desktop.windowing import MonitorInfo


class PopupTests(unittest.TestCase):
    def test_click_hides_then_restores_the_same_window_without_relaunching(self):
        native = Mock()
        native.visible.return_value = True
        native.uncovered.return_value = True
        launch = Mock()
        popup = TrayPopup(lambda: 123, launch, native)
        popup.toggle()
        popup.worker.join(2)
        native.hide.assert_called_once_with(123)
        native.show.assert_not_called()
        native.visible.return_value = False
        native.uncovered.return_value = False
        popup.toggle()
        popup.worker.join(2)
        native.show.assert_called_once_with(123)
        launch.assert_not_called()
        popup.stop()
        native.close.assert_called_once_with(123)

    def test_click_reveals_a_covered_window_on_the_first_click(self):
        native, launch = Mock(), Mock()
        native.visible.return_value = True
        native.uncovered.return_value = False
        popup = TrayPopup(lambda: 123, launch, native)
        popup.toggle()
        popup.worker.join(2)
        native.show.assert_called_once_with(123)
        native.hide.assert_not_called()
        launch.assert_not_called()
        native.uncovered.return_value = True
        popup.toggle()
        popup.worker.join(2)
        native.hide.assert_called_once_with(123)

    def test_toggle_samples_visibility_before_the_worker_is_dispatched(self):
        native = Mock()
        native.uncovered.return_value = True
        popup = TrayPopup(lambda: 123, Mock(), native)
        scheduled = []
        class DeferredThread:
            def __init__(self, target, **_kwargs):
                scheduled.append(target)
            def start(self):
                pass
        with patch("desktop.tray_popup.threading.Thread", DeferredThread):
            popup.toggle()
            native.uncovered.return_value = False
            scheduled[0]()
        native.hide.assert_called_once_with(123)
        native.show.assert_not_called()

    def test_foreground_failure_reports_the_actual_focus_problem(self):
        native, errors = Mock(), Mock()
        native.uncovered.return_value = False
        native.show.return_value = False
        popup = TrayPopup(lambda: 123, Mock(), native, errors)
        popup.toggle()
        popup.worker.join(2)
        native.hide.assert_not_called()
        errors.assert_called_once_with("Windows showed the controls without keyboard focus. Click the controls to activate them.")

    def test_show_restores_a_minimized_or_covered_window_and_hide_never_launches(self):
        native, launch = Mock(), Mock()
        popup = TrayPopup(lambda: 123, launch, native)
        popup.show()
        popup.worker.join(2)
        native.show.assert_called_once_with(123)
        native.hide.assert_not_called()
        other = TrayPopup(lambda: None, launch, native)
        other.hide()
        other.worker.join(2)
        launch.assert_not_called()

    def test_slow_startup_keeps_callbacks_responsive_and_coalesces_clicks(self):
        entered, release = threading.Event(), threading.Event()
        window = []
        def launch():
            entered.set()
            release.wait(2)
            window.append(123)
        start = Mock(side_effect=launch)
        native = Mock()
        popup = TrayPopup(lambda: window[0] if window else None, start, native)
        popup.show()
        self.assertTrue(entered.wait(1))
        popup.toggle()
        popup.show()
        self.assertTrue(popup.worker.is_alive())
        release.set()
        popup.worker.join(2)
        start.assert_called_once()
        native.show.assert_called_once_with(123)

    def test_errors_are_reported_and_exit_cancels_late_presentation(self):
        native, errors = Mock(), Mock()
        native.show.side_effect = RuntimeError("Windows refused the position.")
        popup = TrayPopup(lambda: 123, Mock(), native, errors)
        popup.show()
        popup.worker.join(2)
        errors.assert_called_once_with("Windows refused the position.")
        popup.stop()
        native.reset_mock()
        popup.show()
        popup.toggle()
        native.show.assert_not_called()

    def test_geometry_uses_reference_width_and_shorter_panel_height_at_current_scaling(self):
        self.assertEqual(popup_bounds((0, 0, 2880, 1736), 192), (2051, 448, 821, 1280))

    def test_reference_size_scales_with_the_destination_display(self):
        for dpi, expected in [(96, (410,640)), (120, (513,800)),
                              (144, (616,960)), (192, (821,1280)), (240, (1026,1600))]:
            with self.subTest(dpi=dpi):
                self.assertEqual(popup_bounds((0,0,8000,5000),dpi)[2:],expected)

    def test_geometry_anchors_inside_work_area_at_different_dpi_and_taskbar_edges(self):
        for work, dpi in [((0,0,1920,1040),96), ((48,0,1920,1080),144),
                          ((-1920,48,0,1080),192), ((0,0,320,420),96)]:
            with self.subTest(work=work, dpi=dpi):
                x,y,width,height = popup_bounds(work,dpi)
                self.assertGreater(width,0)
                self.assertGreater(height,0)
                self.assertGreaterEqual(x,work[0])
                self.assertGreaterEqual(y,work[1])
                self.assertLessEqual(x+width,work[2])
                self.assertLessEqual(y+height,work[3])
                self.assertEqual(work[2]-x-width,work[3]-y-height)
                self.assertEqual(work[2]-x-width,round(4*dpi/96))
                self.assertLessEqual(width,460*dpi/96)

    @unittest.skipUnless(os.name == "nt", "Windows tray menu")
    def test_left_click_toggles_and_context_menu_open_always_reveals(self):
        import pystray
        popup = Mock()
        exit_app = Mock()
        menu = tray_menu(pystray,popup,exit_app)
        menu(None)
        popup.toggle.assert_called_once()
        visible = list(menu)
        self.assertEqual([item.text for item in visible], ["Open soundbar controls","Hide controls","Exit"])
        visible[0](None)
        popup.show.assert_called_once()
        visible[1](None)
        popup.hide.assert_called_once()


class NativeActivationTests(unittest.TestCase):
    def test_activation_includes_a_foreground_child_or_owned_dialog(self):
        native = NativePopup.__new__(NativePopup)
        native.user = user = Mock()
        user.IsWindowVisible.return_value = True
        user.IsIconic.return_value = False
        user.GetForegroundWindow.return_value = 123
        self.assertTrue(native.active(123))
        user.GetForegroundWindow.return_value = 456
        user.GetAncestor.side_effect = lambda window, kind: 123 if kind == 2 else 456
        self.assertTrue(native.active(123))
        user.GetAncestor.side_effect = lambda window, kind: 123 if kind == 3 else 456
        self.assertTrue(native.active(123))
        user.GetAncestor.side_effect = lambda window, kind: 789
        self.assertFalse(native.active(123))
        user.IsIconic.return_value = True
        self.assertFalse(native.active(123))

    def test_exit_disposes_owned_host_but_ordinary_browser_close_stays_scoped(self):
        from desktop.window_host import EXIT_MESSAGE
        native = NativePopup.__new__(NativePopup)
        native.user = Mock()
        with patch("desktop.tray_popup.is_host", return_value=True):
            native.close(123)
        native.user.PostMessageW.assert_called_once_with(123, EXIT_MESSAGE, 0, 0)
        native.user.reset_mock()
        with patch("desktop.tray_popup.is_host", return_value=False):
            native.close(456)
        native.user.PostMessageW.assert_called_once_with(456, 0x0010, 0, 0)


@unittest.skipUnless(os.name == "nt", "Native Windows window")
class NativePopupTests(unittest.TestCase):
    def test_real_native_window_can_hide_reopen_and_stay_above_taskbar(self):
        native = NativePopup()
        user = native.user
        user.CreateWindowExW.argtypes = [wintypes.DWORD,wintypes.LPCWSTR,wintypes.LPCWSTR,wintypes.DWORD,
                                        ctypes.c_int,ctypes.c_int,ctypes.c_int,ctypes.c_int,
                                        wintypes.HWND,wintypes.HMENU,wintypes.HINSTANCE,ctypes.c_void_p]
        user.CreateWindowExW.restype = wintypes.HWND
        user.DestroyWindow.argtypes = [wintypes.HWND]
        user.GetWindowRect.argtypes = [wintypes.HWND,ctypes.POINTER(wintypes.RECT)]
        previous = user.SetThreadDpiAwarenessContext(ctypes.c_void_p(-4))
        window = user.CreateWindowExW(0x80,"STATIC","TCL S55H - Tray popup test",0x00cf0000,
                                      100,100,500,500,None,None,None,None)
        self.assertTrue(window)
        try:
            self.assertEqual(_find_browser_window(os.getpid(),include_hidden=True),window)
            native.show(window)
            self.assertTrue(native.visible(window))
            rect = wintypes.RECT()
            self.assertTrue(user.GetWindowRect(window,ctypes.byref(rect)))
            info = MonitorInfo(cbSize=ctypes.sizeof(MonitorInfo))
            self.assertTrue(user.GetMonitorInfoW(user.MonitorFromWindow(None,1),ctypes.byref(info)))
            work = tuple(getattr(info.rcWork,k) for k in ("left","top","right","bottom"))
            self.assertEqual((rect.left,rect.top,rect.right-rect.left,rect.bottom-rect.top),
                             popup_bounds(work,user.GetDpiForWindow(window) or 96))
            native.hide(window)
            self.assertFalse(native.visible(window))
            self.assertEqual(_find_browser_window(os.getpid(),include_hidden=True),window)
            native.show(window)
            self.assertTrue(native.visible(window))
        finally:
            user.DestroyWindow(window)
            if previous:
                user.SetThreadDpiAwarenessContext(previous)




class PanelVisibilityTests(unittest.TestCase):
    def native(self):
        native = NativePopup.__new__(NativePopup)
        native.user = user = Mock()
        user.IsWindowVisible.return_value = True
        user.IsIconic.return_value = False
        user.GetDpiForWindow.return_value = 192
        user.SetThreadDpiAwarenessContext.return_value = -4
        def client(_window, rect):
            rect._obj.right, rect._obj.bottom = 795, 1209
            return True
        def origin(_window, point):
            point._obj.x, point._obj.y = 100, 200
            return True
        user.GetClientRect.side_effect = client
        user.ClientToScreen.side_effect = origin
        user.WindowFromPoint.return_value = 321
        user.GetAncestor.return_value = 123
        return native

    def test_exposed_panel_is_dismissible_when_the_tray_has_keyboard_focus(self):
        native = self.native()
        native.user.GetForegroundWindow.return_value = 999
        self.assertTrue(native.uncovered(123))
        self.assertEqual(native.user.WindowFromPoint.call_count, 3)

    def test_a_covering_window_or_hidden_panel_is_revealed_instead(self):
        native = self.native()
        native.user.GetAncestor.return_value = 999
        self.assertFalse(native.uncovered(123))
        native.user.IsIconic.return_value = True
        native.user.WindowFromPoint.reset_mock()
        self.assertFalse(native.uncovered(123))
        native.user.WindowFromPoint.assert_not_called()


if __name__ == "__main__":
    unittest.main()
