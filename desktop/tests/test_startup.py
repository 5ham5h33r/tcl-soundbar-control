"""Startup registration stays opt-in, reversible, and limited to the app's user value."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

from desktop.startup import RUN_KEY, VALUE_NAME, WindowsStartup


class StartupTests(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory(prefix="soundbar startup ")
        self.addCleanup(self.temp.cleanup)
        self.executable = Path(self.temp.name) / "Soundbar Control.exe"
        self.executable.touch()
        self.registry = Mock()
        self.registry.OpenKey.return_value.__enter__ = Mock(return_value=Mock())
        self.registry.OpenKey.return_value.__exit__ = Mock(return_value=False)
        self.registry.CreateKeyEx.return_value.__enter__ = Mock(return_value=Mock())
        self.registry.CreateKeyEx.return_value.__exit__ = Mock(return_value=False)
        with patch("desktop.startup.os.name", "nt"):
            self.startup = WindowsStartup(self.executable, self.registry)

    def test_command_quotes_the_exe_and_starts_only_the_tray(self):
        self.assertEqual(self.startup.command(), '"' + str(self.executable.resolve()) + '" --no-browser')
        self.registry.SetValueEx.assert_not_called()

    def test_enable_sets_only_the_current_user_app_value(self):
        self.startup.set_enabled(True)
        self.registry.CreateKeyEx.assert_called_once_with(
            self.registry.HKEY_CURRENT_USER, RUN_KEY, 0, self.registry.KEY_SET_VALUE)
        self.registry.SetValueEx.assert_called_once_with(
            self.registry.CreateKeyEx.return_value.__enter__.return_value,
            VALUE_NAME, 0, self.registry.REG_SZ, self.startup.command())

    def test_disable_deletes_only_the_app_value_and_missing_is_harmless(self):
        self.startup.set_enabled(False)
        self.registry.DeleteValue.assert_called_once_with(
            self.registry.OpenKey.return_value.__enter__.return_value, VALUE_NAME)
        self.registry.OpenKey.side_effect = FileNotFoundError()
        self.startup.set_enabled(False)
        self.registry.DeleteKey.assert_not_called()

    def test_checked_state_requires_this_exe_and_the_expected_type(self):
        self.registry.QueryValueEx.return_value = (self.startup.command(), self.registry.REG_SZ)
        self.assertTrue(self.startup.is_enabled())
        self.registry.QueryValueEx.return_value = ('"C:\\old\\app.exe" --no-browser', self.registry.REG_SZ)
        self.assertFalse(self.startup.is_enabled())
        self.registry.OpenKey.side_effect = FileNotFoundError()
        self.assertFalse(self.startup.is_enabled())

    def test_access_errors_do_not_crash_menu_and_writes_propagate_for_feedback(self):
        self.registry.OpenKey.side_effect = PermissionError("Blocked by policy")
        self.assertFalse(self.startup.is_enabled())
        with self.assertRaises(PermissionError):
            self.startup.set_enabled(False)

    def test_source_mode_cannot_register_a_python_runtime(self):
        with patch("desktop.startup.sys.frozen", False, create=True):
            startup = WindowsStartup(registry=self.registry)
        self.assertFalse(startup.available)
        self.assertFalse(startup.is_enabled())
        with self.assertRaises(RuntimeError):
            startup.set_enabled(True)
        self.registry.SetValueEx.assert_not_called()

    def test_missing_executable_and_too_long_command_are_rejected(self):
        self.executable.unlink()
        with self.assertRaises(OSError):
            self.startup.set_enabled(True)
        self.startup.executable = Path("C:/" + "long/" * 60 + "soundbar.exe")
        with self.assertRaises(ValueError):
            self.startup.set_enabled(True)
        self.registry.SetValueEx.assert_not_called()


if __name__ == "__main__":
    unittest.main()
