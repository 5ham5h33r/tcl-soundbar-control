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
        launch = Mock()
        popup = TrayPopup(lambda: 123, launch, native)
        popup.toggle()
        popup.worker.join(2)
        native.hide.assert_called_once_with(123)
        native.show.assert_not_called()
        native.visible.return_value = False
        popup.toggle()
        popup.worker.join(2)
        native.show.assert_called_once_with(123)
        launch.assert_not_called()
        popup.stop()
        native.close.assert_called_once_with(123)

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

    def test_geometry_matches_measured_ghelper_window_at_current_scaling(self):
        self.assertEqual(popup_bounds((0, 0, 2880, 1736), 192), (2035, 297, 821, 1415))

    def test_reference_size_scales_with_the_destination_display(self):
        for dpi, expected in [(96, (410,708)), (120, (513,884)),
                              (144, (616,1061)), (192, (821,1415)), (240, (1026,1769))]:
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


if __name__ == "__main__":
    unittest.main()
