"""Own the Windows SDK helper; the browser never owns the Windows Bluetooth session."""
from concurrent.futures import Future, TimeoutError as FutureTimeout
import json
import os
from pathlib import Path
import subprocess
import sys
import threading


def helper_path():
    if getattr(sys, "frozen", False):
        return Path(sys._MEIPASS) / "native" / "Soundbar.Native.exe"
    return Path(__file__).resolve().parent.parent / "native" / "Soundbar.Native" / "bin" / "publish" / "Soundbar.Native.exe"


class NativeBluetooth:
    def __init__(self, data_dir, executable=None):
        self.data_dir = Path(data_dir)
        self.executable = Path(executable) if executable else helper_path()
        self.lock = threading.RLock()
        self.write_lock = threading.Lock()
        self.pending = {}
        self.sequence = 0
        self.process = None
        self.closed = False

    def warm(self):
        try:
            self.call("snapshot")
        except RuntimeError:
            pass  # The authenticated API reports startup failures and permits another attempt.

    @property
    def available(self):
        return os.name == "nt" and self.executable.is_file() and not self.closed

    def _start(self):
        with self.lock:
            if self.closed or not self.available:
                raise RuntimeError("The Windows Bluetooth component is unavailable.")
            if self.process is not None and self.process.poll() is None:
                return self.process
            self.data_dir.mkdir(parents=True, exist_ok=True)
            process = subprocess.Popen([str(self.executable), str(self.data_dir)], stdin=subprocess.PIPE,
                                       stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                       text=True, encoding="utf-8", bufsize=1,
                                       creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            self.process = process
            threading.Thread(target=self._read, args=(process,), daemon=True,
                             name="Windows Bluetooth replies").start()
            return process

    def _read(self, process):
        try:
            for line in process.stdout:
                try:
                    response = json.loads(line)
                    with self.lock:
                        entry = self.pending.pop(response.get("id"), None)
                    if entry is None or entry[1] is not process:
                        continue
                    future = entry[0]
                    if response.get("ok") is True:
                        future.set_result(response.get("data"))
                    else:
                        future.set_exception(RuntimeError(response.get("error") or "Windows Bluetooth failed."))
                except (ValueError, TypeError):
                    continue
        finally:
            with self.lock:
                waiting = [identity for identity, (_, owner) in self.pending.items() if owner is process]
                for identity in waiting:
                    future, _ = self.pending.pop(identity)
                    if not future.done():
                        future.set_exception(RuntimeError("The Windows Bluetooth component stopped. Try Connect again."))
            process.stdout.close()

    def call(self, action, **values):
        process = self._start()
        future = Future()
        with self.lock:
            self.sequence += 1
            identity = self.sequence
            self.pending[identity] = (future, process)
        try:
            with self.write_lock:
                process.stdin.write(json.dumps(dict(values, id=identity, action=action), separators=(",", ":")) + "\n")
                process.stdin.flush()
            timeout = {"connect": 38, "scan": 10, "write": 9, "disconnect": 9, "forget": 9}.get(action, 12)
            return future.result(timeout=timeout)
        except FutureTimeout as error:
            raise RuntimeError("Windows Bluetooth took too long to respond. Use Select soundbar to retry.") from error
        except (OSError, ValueError) as error:
            raise RuntimeError("The Windows Bluetooth component is unavailable. Try Connect again.") from error
        finally:
            with self.lock:
                self.pending.pop(identity, None)

    def close(self):
        with self.lock:
            self.closed = True
            process = self.process
        if process is None:
            return
        if process.poll() is None:
            try:
                with self.write_lock:
                    process.stdin.write('{"action":"exit"}\n')
                    process.stdin.flush()
                process.wait(timeout=8)
            except (OSError, ValueError, subprocess.TimeoutExpired):
                process.terminate()  # Only this bridge's own helper process.
                process.wait(timeout=3)
        if process.stdin:
            process.stdin.close()


def validate_command(body):
    if not isinstance(body, dict) or not isinstance(body.get("action"), str):
        raise ValueError("Choose a Bluetooth action.")
    action = body["action"]
    fields = {
        "connect": {"action", "deviceId"}, "disconnect": {"action"}, "forget": {"action"},
        "preferences": {"action", "autoReconnect"}, "write": {"action", "packet", "sessionId"},
    }
    if action not in fields or set(body) - fields[action]:
        raise ValueError("Unsupported Bluetooth action.")
    if action == "connect" and "deviceId" in body and (
            not isinstance(body["deviceId"], str) or len(body["deviceId"]) != 16
            or any(letter not in "0123456789abcdefABCDEF" for letter in body["deviceId"])):
        raise ValueError("Select a discovered or saved soundbar.")
    if action == "preferences" and type(body.get("autoReconnect")) is not bool:
        raise ValueError("Choose whether to reconnect automatically.")
    if action == "write":
        packet, session = body.get("packet"), body.get("sessionId")
        if (not isinstance(packet, list) or len(packet) != 14
                or any(type(value) is not int or not 0 <= value <= 255 for value in packet)
                or not isinstance(session, str) or len(session) != 32
                or any(letter not in "0123456789abcdefABCDEF" for letter in session)):
            raise ValueError("Use a valid command for the current control session.")
    return action, {key: value for key, value in body.items() if key != "action"}
