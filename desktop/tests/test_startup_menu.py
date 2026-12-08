"""Tray startup choice reflects registration and reports failures without changing other controls."""
import os
import unittest
from unittest.mock import Mock

from desktop.tray_popup import tray_menu


@unittest.skipUnless(os.name == "nt", "Windows tray menu")
class StartupMenuTests(unittest.TestCase):
    def test_startup_toggles_both_ways_and_updates_the_checkmark_without_launching(self):
        import pystray
        icon, popup, startup = Mock(), Mock(), Mock(available=True)
        state = {"enabled": False}
        startup.is_enabled.side_effect = lambda: state["enabled"]
        startup.set_enabled.side_effect = lambda value: state.update(enabled=value)
        menu = tray_menu(pystray, popup, Mock(), startup)
        item = next(item for item in menu if item.text == "Run at Windows startup")
        startup.set_enabled.assert_not_called()
        self.assertFalse(item.checked)
        self.assertTrue(item.enabled)
        item(icon)
        self.assertTrue(item.checked)
        item(icon)
        self.assertFalse(item.checked)
        self.assertEqual(icon.update_menu.call_count, 2)
        popup.show.assert_not_called()
        popup.toggle.assert_not_called()
        icon.notify.assert_not_called()

    def test_registration_error_is_visible_without_claiming_success(self):
        import pystray
        startup = Mock(available=True)
        startup.is_enabled.return_value = False
        startup.set_enabled.side_effect = PermissionError("Blocked by policy")
        icon = Mock()
        menu = tray_menu(pystray, Mock(), Mock(), startup)
        item = next(item for item in menu if item.text == "Run at Windows startup")
        item(icon)
        self.assertFalse(item.checked)
        icon.notify.assert_called_once_with(
            "Could not change Windows startup: Blocked by policy", "Soundbar controls")
        icon.update_menu.assert_not_called()

    def test_source_build_offers_no_active_startup_registration(self):
        import pystray
        startup = Mock(available=False)
        startup.is_enabled.return_value = False
        menu = tray_menu(pystray, Mock(), Mock(), startup)
        item = next(item for item in menu if item.text == "Run at Windows startup")
        self.assertFalse(item.enabled)
        startup.set_enabled.assert_not_called()


if __name__ == "__main__":
    unittest.main()
