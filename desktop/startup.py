"""Opt-in sign-in launch for the packaged Windows app, scoped to the current user."""
import os
from pathlib import Path
import subprocess
import sys

RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
VALUE_NAME = "TCLSoundbarControl"


class WindowsStartup:
    def __init__(self, executable=None, registry=None):
        if executable is None and getattr(sys, "frozen", False):
            executable = sys.executable
        self.executable = Path(executable).resolve() if executable else None
        self.available = os.name == "nt" and self.executable is not None
        if registry is None and self.available:
            import winreg
            registry = winreg
        self.registry = registry

    def command(self):
        if not self.available:
            raise RuntimeError("Windows startup is available in the downloaded Windows app.")
        command = subprocess.list2cmdline([str(self.executable), "--no-browser"])
        if len(command) > 260:
            raise ValueError("Move the app to a shorter folder path before enabling Windows startup.")
        return command

    def is_enabled(self):
        if not self.available:
            return False
        registry = self.registry
        try:
            with registry.OpenKey(registry.HKEY_CURRENT_USER, RUN_KEY, 0, registry.KEY_READ) as key:
                value, kind = registry.QueryValueEx(key, VALUE_NAME)
            return kind == registry.REG_SZ and value == self.command()
        except (OSError, ValueError):
            return False

    def set_enabled(self, enabled):
        if not self.available:
            raise RuntimeError("Windows startup is available in the downloaded Windows app.")
        registry = self.registry
        if enabled:
            command = self.command()
            if not self.executable.is_file():
                raise OSError("Keep the app in a permanent folder before enabling Windows startup.")
            with registry.CreateKeyEx(registry.HKEY_CURRENT_USER, RUN_KEY, 0,
                                      registry.KEY_SET_VALUE) as key:
                registry.SetValueEx(key, VALUE_NAME, 0, registry.REG_SZ, command)
        else:
            try:
                with registry.OpenKey(registry.HKEY_CURRENT_USER, RUN_KEY, 0,
                                      registry.KEY_SET_VALUE) as key:
                    registry.DeleteValue(key, VALUE_NAME)
            except FileNotFoundError:
                pass
