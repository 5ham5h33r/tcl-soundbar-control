"""Pinning is opt-in, survives native window actions, and never opens a hidden app."""
import ctypes
from ctypes import wintypes
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

from desktop.always_on_top import AlwaysOnTop
from desktop.tray_popup import NativePopup, TrayPopup, tray_menu
from desktop.windowing import WindowLayout


class PreferenceTests(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.find = Mock(return_value=123)
        self.native = Mock()
        self.preference = AlwaysOnTop(self.temp.name, self.find, self.native)

    def test_default_off_and_malformed_preferences_do_not_pin(self):
        self.assertFalse(self.preference.is_enabled())
        for value in ('{bad', '[]', 'true', '{"alwaysOnTop":"true"}', '{"alwaysOnTop":1}'):
            with self.subTest(value=value):
                self.preference.file.write_text(value)
                self.assertFalse(self.preference.is_enabled())
        self.native.assert_not_called()

    def test_toggling_updates_current_frame_and_persists_both_values(self):
        self.preference.set_enabled(True)
        self.native.assert_called_once_with(123, True)
        restored = AlwaysOnTop(self.temp.name, self.find, self.native)
        self.assertTrue(restored.is_enabled())
        restored.set_enabled(False)
        self.native.assert_called_with(123, False)
        self.assertFalse(self.preference.is_enabled())
        self.assertEqual(json.loads(self.preference.file.read_text()), {"alwaysOnTop": False})

    def test_hidden_or_unopened_app_can_be_configured_without_launching(self):
        self.find.return_value = None
        self.preference.set_enabled(True)
        self.native.assert_not_called()
        self.preference.apply(456)
        self.native.assert_called_once_with(456, True)
        self.preference.set_enabled(False)
        self.assertFalse(self.preference.is_enabled())

    def test_native_failure_does_not_save_a_false_success(self):
        self.native.side_effect = RuntimeError("Windows refused")
        with self.assertRaises(RuntimeError):
            self.preference.set_enabled(True)
        self.assertFalse(self.preference.file.exists())

    def test_failed_save_rolls_back_window_and_cleans_temporary_file(self):
        with patch("desktop.always_on_top.os.replace", side_effect=PermissionError("Read-only folder")):
            with self.assertRaises(PermissionError):
                self.preference.set_enabled(True)
        self.assertEqual(self.native.call_args_list[0].args, (123, True))
        self.assertEqual(self.native.call_args_list[1].args, (123, False))
        self.assertFalse(self.preference.is_enabled())
        self.assertEqual(list(Path(self.temp.name).iterdir()), [])

    def test_show_reapplies_saved_choice_to_a_recreated_frame(self):
        window = []
        self.preference.find_window = lambda: window[0] if window else None
        self.preference.set_enabled(True)
        native = Mock()
        popup = TrayPopup(self.preference.find_window, lambda: window.append(789),
                          native=native, always_on_top=self.preference)
        popup.show()
        popup.worker.join(2)
        self.native.assert_called_once_with(789, True)
        native.show.assert_called_once_with(789)
        native.close.assert_not_called()


@unittest.skipUnless(os.name == "nt", "Windows tray and window APIs")
class WindowsTests(unittest.TestCase):
    def test_menu_toggles_checked_state_without_showing_or_restarting_controls(self):
        import pystray
        with TemporaryDirectory() as root:
            native, popup, icon = Mock(), Mock(), Mock()
            preference = AlwaysOnTop(root, lambda: 123, native)
            menu = tray_menu(pystray, popup, Mock(), always_on_top=preference)
            item = next(item for item in menu if item.text == "Always on top")
            self.assertFalse(item.checked)
            item(icon)
            self.assertTrue(item.checked)
            item(icon)
            self.assertFalse(item.checked)
            self.assertEqual(icon.update_menu.call_count, 2)
            popup.show.assert_not_called()
            popup.launch.assert_not_called()
            icon.notify.assert_not_called()

    def test_menu_failure_notifies_without_changing_checkmark(self):
        import pystray
        preference = Mock()
        preference.is_enabled.return_value = False
        preference.set_enabled.side_effect = OSError("Settings could not be saved")
        icon = Mock()
        item = next(item for item in tray_menu(pystray, Mock(), Mock(), always_on_top=preference)
                    if item.text == "Always on top")
        item(icon)
        self.assertFalse(item.checked)
        icon.notify.assert_called_once_with(
            "Could not change Always on top: Settings could not be saved", "Soundbar controls")
        icon.update_menu.assert_not_called()

    def test_native_toggle_preserves_geometry_and_hidden_state_and_survives_show_and_resize(self):
        native = NativePopup()
        user = native.user
        user.CreateWindowExW.argtypes = [wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD,
                                        ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                                        wintypes.HWND, wintypes.HMENU, wintypes.HINSTANCE, ctypes.c_void_p]
        user.CreateWindowExW.restype = wintypes.HWND
        user.DestroyWindow.argtypes = [wintypes.HWND]
        user.GetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int]
        user.GetWindowLongPtrW.restype = ctypes.c_ssize_t
        user.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
        window = user.CreateWindowExW(0x80, "STATIC", "Soundbar pinning test", 0x00cf0000,
                                      100, 100, 500, 500, None, None, None, None)
        self.assertTrue(window)
        try:
            before = wintypes.RECT()
            user.GetWindowRect(window, ctypes.byref(before))
            native.set_topmost(window, True)
            self.assertTrue(user.GetWindowLongPtrW(window, -20) & 0x8)
            self.assertFalse(native.visible(window))
            after = wintypes.RECT()
            user.GetWindowRect(window, ctypes.byref(after))
            self.assertEqual(bytes(before), bytes(after))
            native.show(window)
            self.assertTrue(user.GetWindowLongPtrW(window, -20) & 0x8)
            with TemporaryDirectory() as root:
                layout = WindowLayout(root, lambda: window)
                layout("compact")
                self.assertTrue(user.GetWindowLongPtrW(window, -20) & 0x8)
                layout("auto")
                self.assertTrue(user.GetWindowLongPtrW(window, -20) & 0x8)
            native.hide(window)
            native.show(window)
            self.assertTrue(user.GetWindowLongPtrW(window, -20) & 0x8)
            native.hide(window)
            native.set_topmost(window, False)
            self.assertFalse(native.visible(window))
            self.assertFalse(user.GetWindowLongPtrW(window, -20) & 0x8)
        finally:
            user.DestroyWindow(window)


if __name__ == "__main__":
    unittest.main()
