"""Native Bluetooth requests stay private, bounded, validated, and session bound."""
import http.client
import json
import threading
import unittest
from unittest.mock import Mock
from desktop.app import Server
from desktop.native_bluetooth import validate_command


class CommandValidationTests(unittest.TestCase):
    def test_unknown_actions_extra_fields_and_invalid_packets_are_rejected(self):
        bad = [{}, {"action": "exit"}, {"action": "connect", "address": "arbitrary"},
               {"action": "connect", "deviceId": "wrong"}, {"action": "preferences", "autoReconnect": 1},
               {"action": "write", "packet": [True] * 14, "sessionId": "a" * 32},
               {"action": "write", "packet": [0] * 14, "sessionId": "old-session"}]
        for body in bad:
            with self.subTest(body=body), self.assertRaises(ValueError): validate_command(body)

    def test_supported_actions_retain_current_session_and_exact_packet(self):
        packet = [82, 67, 1, 5, 0, 7, 0, 6, 0, 1, 0, 0, 0, 0]
        action, values = validate_command({"action": "write", "packet": packet, "sessionId": "a" * 32})
        self.assertEqual(action, "write")
        self.assertEqual(values, {"packet": packet, "sessionId": "a" * 32})
        self.assertEqual(validate_command({"action": "connect"}), ("connect", {}))


class NativeEndpointTests(unittest.TestCase):
    def setUp(self):
        self.native = Mock()
        self.native.call.return_value = {"status": "disconnected", "state": {}, "logs": []}
        self.server = Server(0, bluetooth=self.native)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.origin = "http://127.0.0.1:" + str(self.server.server_port)

    def tearDown(self):
        self.server.shutdown(); self.server.server_close(); self.thread.join(timeout=2)

    def request(self, method, path, body=None, token=True, origin=True):
        headers = {"Content-Type": "application/json"}
        if token: headers["X-App-Token"] = self.server.window_token
        if origin: headers["Origin"] = self.origin
        connection = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=3)
        connection.request(method, path, json.dumps(body) if body is not None else None, headers)
        response = connection.getresponse(); content = json.loads(response.read()); connection.close()
        return response.status, content

    def test_state_and_discovery_require_the_private_app_token(self):
        for path in ("/bluetooth-state", "/bluetooth-devices"):
            self.assertEqual(self.request("GET", path, token=False)[0], 403)
        self.native.call.assert_not_called()
        self.assertEqual(self.request("GET", "/bluetooth-state")[0], 200)
        self.native.call.assert_called_once_with("snapshot")

    def test_commands_require_same_origin_and_reject_internal_exit(self):
        self.assertEqual(self.request("POST", "/bluetooth-command", {"action": "connect"}, origin=False)[0], 403)
        self.assertEqual(self.request("POST", "/bluetooth-command", {"action": "exit"})[0], 400)
        self.native.call.assert_not_called()
        self.assertEqual(self.request("POST", "/bluetooth-command", {"action": "connect"})[0], 200)
        self.native.call.assert_called_once_with("connect")

    def test_write_is_forwarded_once_with_its_session_and_failure_is_not_retried(self):
        self.native.call.side_effect = RuntimeError("Session changed")
        packet = [82, 67, 1, 5, 0, 7, 0, 6, 0, 1, 0, 0, 0, 0]
        status, body = self.request("POST", "/bluetooth-command", {"action": "write", "packet": packet, "sessionId": "a" * 32})
        self.assertEqual(status, 409)
        self.assertEqual(body["error"], "Session changed")
        self.native.call.assert_called_once_with("write", packet=packet, sessionId="a" * 32)


if __name__ == "__main__": unittest.main()
