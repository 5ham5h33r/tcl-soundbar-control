"""Media sessions remain separate from Bluetooth, bounded, and protected by local tokens."""
import asyncio
from io import BytesIO
import http.client
import json
from types import SimpleNamespace
import threading
import unittest
from unittest.mock import AsyncMock, Mock

from desktop.app import Server
from desktop.media import MediaService, encode_artwork


def fake_session(title="Sample track", artist="Artist"):
    controls = SimpleNamespace(is_play_enabled=True, is_pause_enabled=True,
                               is_previous_enabled=False, is_next_enabled=True)
    properties = SimpleNamespace(title=title, artist=artist, album_title="Album", thumbnail=object())
    session = Mock(source_app_user_model_id="Spotify.exe")
    session.try_get_media_properties_async = AsyncMock(return_value=properties)
    session.get_playback_info.return_value = SimpleNamespace(controls=controls, playback_status=4)
    session.try_play_async = AsyncMock(return_value=True)
    session.try_pause_async = AsyncMock(return_value=True)
    session.try_skip_next_async = AsyncMock(return_value=True)
    session.try_skip_previous_async = AsyncMock(return_value=True)
    return session


class SessionTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.session = fake_session()
        self.manager = Mock()
        self.manager.get_current_session.return_value = self.session
        self.art = AsyncMock(return_value="data:image/png;base64,eA==")
        self.media = MediaService(self.manager, self.art)

    async def test_real_metadata_caps_and_art_are_returned_and_art_is_cached(self):
        one = (await self.media.snapshot())["session"]
        two = (await self.media.snapshot())["session"]
        self.assertEqual(one["id"], two["id"])
        self.assertEqual(one["title"], "Sample track")
        self.assertEqual(one["app"], "Spotify")
        self.assertTrue(one["playing"])
        self.assertFalse(one["controls"]["previous"])
        self.art.assert_awaited_once()
        self.session.try_pause_async.assert_not_awaited()

    async def test_absent_or_blank_session_is_hidden_and_does_not_invent_metadata(self):
        self.manager.get_current_session.return_value = None
        self.assertIsNone((await self.media.snapshot())["session"])
        self.manager.get_current_session.return_value = fake_session(title="")
        self.assertIsNone((await self.media.snapshot())["session"])
        self.art.assert_not_awaited()

    async def test_stale_session_command_is_rejected_instead_of_controlling_another_player(self):
        old = (await self.media.snapshot())["session"]["id"]
        self.manager.get_current_session.return_value = fake_session()
        with self.assertRaisesRegex(RuntimeError, "player changed"):
            await self.media.command(old, "next")
        self.session.try_skip_next_async.assert_not_awaited()
        fresh = (await self.media.snapshot())["session"]["id"]
        self.assertNotEqual(old, fresh)

    async def test_explicit_command_once_and_unsupported_or_rejected_commands_are_not_retried(self):
        identity = (await self.media.snapshot())["session"]["id"]
        self.assertTrue((await self.media.command(identity, "pause"))["accepted"])
        self.session.try_pause_async.assert_awaited_once()
        with self.assertRaisesRegex(RuntimeError, "does not support"):
            await self.media.command(identity, "previous")
        self.session.try_skip_previous_async.assert_not_awaited()
        self.session.try_skip_next_async.return_value = False
        with self.assertRaisesRegex(RuntimeError, "did not accept"):
            await self.media.command(identity, "next")
        self.session.try_skip_next_async.assert_awaited_once()
        with self.assertRaises(ValueError):
            await self.media.command(identity, "power")

    async def test_artwork_failure_does_not_break_controls_and_track_changes_refresh_art(self):
        self.art.side_effect = OSError("No artwork")
        state = (await self.media.snapshot())["session"]
        self.assertIsNone(state["artwork"])
        self.session.try_get_media_properties_async.return_value.title = "Another track"
        self.art.side_effect = None
        self.art.return_value = None
        self.assertEqual((await self.media.snapshot())["session"]["title"], "Another track")
        self.assertEqual(self.art.await_count, 2)


class ArtworkTests(unittest.TestCase):
    def test_artwork_is_decoded_and_resized_to_a_small_png(self):
        from PIL import Image
        raw = BytesIO()
        Image.new("RGB", (500, 500)).save(raw, format="JPEG")
        encoded = encode_artwork(raw.getvalue())
        self.assertTrue(encoded.startswith("data:image/png;base64,"))
        self.assertLess(len(encoded), 2000)


class EndpointTests(unittest.TestCase):
    def setUp(self):
        self.media = Mock(available=True)
        self.media.snapshot.return_value = {"available": True, "session": None}
        self.media.command.return_value = {"accepted": True}
        self.server = Server(0, media=self.media)
        self.worker = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.worker.start()
        self.origin = "http://127.0.0.1:" + str(self.server.server_port)

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()

    def request(self, method, path, body=None, **headers):
        connection = http.client.HTTPConnection("127.0.0.1", self.server.server_port)
        connection.request(method, path, body=body, headers=headers)
        response = connection.getresponse()
        result = response.status, response.read()
        connection.close()
        return result

    def auth(self):
        return {"Origin": self.origin, "X-App-Token": self.server.window_token,
                "Content-Type": "application/json"}

    def test_media_metadata_requires_token_and_rejects_foreign_origins(self):
        self.assertEqual(self.request("GET", "/media-session")[0], 403)
        self.assertEqual(self.request("GET", "/media-session", **{
            "X-App-Token": self.server.window_token, "Origin": "https://foreign.test"})[0], 403)
        self.media.snapshot.assert_not_called()
        self.assertEqual(self.request("GET", "/media-session", **self.auth())[0], 200)
        self.media.snapshot.assert_called_once()

    def test_only_same_origin_token_json_and_known_actions_reach_the_player(self):
        body = json.dumps({"sessionId": "current", "action": "next"})
        self.assertEqual(self.request("POST", "/media-command", body)[0], 403)
        no_origin = self.auth(); no_origin.pop("Origin")
        self.assertEqual(self.request("POST", "/media-command", body, **no_origin)[0], 403)
        for invalid in ({"sessionId": "current", "action": "volume"},
                        {"sessionId": "current", "action": "next", "extra": True}, [],
                        {"sessionId": 1, "action": "play"}):
            self.assertEqual(self.request("POST", "/media-command", json.dumps(invalid), **self.auth())[0], 400)
        self.media.command.assert_not_called()
        self.assertEqual(self.request("POST", "/media-command", body, **self.auth())[0], 200)
        self.media.command.assert_called_once_with("current", "next")

    def test_player_failure_returns_recoverable_error_without_retry(self):
        self.media.command.side_effect = RuntimeError("The media player changed. Try again.")
        status, body = self.request("POST", "/media-command", json.dumps({"sessionId": "old", "action": "play"}), **self.auth())
        self.assertEqual(status, 409)
        self.assertIn(b"player changed", body)
        self.media.command.assert_called_once()
