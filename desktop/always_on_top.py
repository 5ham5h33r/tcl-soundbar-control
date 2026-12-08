"""Saved, opt-in window pinning. Only the validated app frame is targeted."""
import json
import os
from pathlib import Path
import tempfile
import threading


class AlwaysOnTop:
    def __init__(self, data_dir, find_window, set_topmost):
        self.file = Path(data_dir) / "window-options.json"
        self.find_window = find_window
        self.set_topmost = set_topmost
        self.lock = threading.Lock()

    def is_enabled(self):
        try:
            saved = json.loads(self.file.read_text(encoding="utf-8"))
            return isinstance(saved, dict) and saved.get("alwaysOnTop") is True
        except (OSError, ValueError):
            return False

    def _save(self, enabled):
        self.file.parent.mkdir(parents=True, exist_ok=True)
        temporary = None
        try:
            with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=self.file.parent,
                                             prefix="window-options-", suffix=".tmp", delete=False) as file:
                temporary = Path(file.name)
                json.dump({"alwaysOnTop": enabled}, file)
            os.replace(temporary, self.file)
        finally:
            if temporary:
                try:
                    temporary.unlink(missing_ok=True)
                except OSError:
                    pass

    def apply(self, window):
        with self.lock:
            self.set_topmost(window, self.is_enabled())

    def set_enabled(self, enabled):
        if type(enabled) is not bool:
            raise ValueError("Choose whether Always on top is on or off.")
        with self.lock:
            previous = self.is_enabled()
            window = self.find_window()
            if window:
                self.set_topmost(window, enabled)
            try:
                self._save(enabled)
            except OSError:
                if window:
                    try:
                        self.set_topmost(window, previous)
                    except (OSError, RuntimeError):
                        pass
                raise
