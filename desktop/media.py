"""Local Windows media sessions. Playback commands target one observed session, never Bluetooth."""
import asyncio
import base64
from concurrent.futures import TimeoutError as FutureTimeout
from io import BytesIO
import os
import threading
import time
import uuid

MAX_ART_BYTES = 2 * 1024 * 1024
ACTIONS = {"play": "try_play_async", "pause": "try_pause_async",
           "previous": "try_skip_previous_async", "next": "try_skip_next_async"}


def check_bindings():
    # These explicit imports also tell the freezer which namespace tables to bundle.
    import winrt.windows.foundation
    import winrt.windows.foundation.collections
    import winrt.windows.storage.streams
    import winrt.windows.media.control


def player_name(app_id):
    lowered = app_id.lower()
    for marker, name in (("spotify", "Spotify"), ("chrome", "Chrome"), ("msedge", "Edge"),
                         ("firefox", "Firefox"), ("vlc", "VLC"), ("zunemusic", "Media Player"),
                         ("itunes", "iTunes"), ("applemusic", "Apple Music")):
        if marker in lowered:
            return name
    return "Media player"


def encode_artwork(raw):
    from PIL import Image, ImageOps
    with Image.open(BytesIO(raw)) as image:
        if image.width * image.height > 16_000_000:
            return None
        image = ImageOps.exif_transpose(image)
        image.thumbnail((96, 96))
        output = BytesIO()
        image.convert("RGB").save(output, format="PNG")
    return "data:image/png;base64," + base64.b64encode(output.getvalue()).decode("ascii")


async def read_artwork(reference):
    if reference is None:
        return None
    from winrt.windows.storage.streams import DataReader
    stream = await reference.open_read_async()
    try:
        if not 0 < stream.size <= MAX_ART_BYTES:
            return None
        with DataReader(stream.get_input_stream_at(0)) as reader:
            count = await reader.load_async(stream.size)
            raw = bytearray(count)
            reader.read_bytes(raw)
        try:
            return encode_artwork(raw)
        except (OSError, ValueError):
            return None
    finally:
        stream.close()


class MediaService:
    """All WinRT objects stay on the media worker's event loop."""
    def __init__(self, manager=None, artwork_loader=read_artwork):
        self.manager = manager
        self.artwork_loader = artwork_loader
        self.lock = asyncio.Lock()
        self.session = None
        self.session_id = None
        self.art_key = None
        self.artwork = None
        self.art_time = 0

    async def _manager(self):
        if self.manager is None:
            from winrt.windows.media.control import GlobalSystemMediaTransportControlsSessionManager
            self.manager = await GlobalSystemMediaTransportControlsSessionManager.request_async()
        return self.manager

    def _clear(self):
        self.session = self.session_id = self.art_key = self.artwork = None

    async def snapshot(self):
        async with self.lock:
            manager = await self._manager()
            session = manager.get_current_session()
            if session is None:
                self._clear()
                return {"available": True, "session": None}
            if session != self.session:
                self._clear()
                self.session = session
                self.session_id = uuid.uuid4().hex
            properties = await session.try_get_media_properties_async()
            if session != manager.get_current_session():
                self._clear()
                return {"available": True, "session": None}
            if properties is None or not properties.title.strip():
                self._clear()
                return {"available": True, "session": None}
            info = session.get_playback_info()
            controls = info.controls
            title = properties.title[:512]
            artist = properties.artist[:256]
            key = (self.session_id, title, artist, properties.album_title)
            if key != self.art_key or time.monotonic() - self.art_time > (30 if self.artwork else 3):
                self.art_key, self.art_time = key, time.monotonic()
                self.artwork = None
                try:
                    self.artwork = await asyncio.wait_for(self.artwork_loader(properties.thumbnail), 1)
                except (OSError, ValueError, TimeoutError):
                    pass
            return {"available": True, "session": {
                "id": self.session_id, "app": player_name(session.source_app_user_model_id),
                "title": title, "artist": artist, "playing": int(info.playback_status) == 4,
                "artwork": self.artwork,
                "controls": {"play": bool(controls.is_play_enabled), "pause": bool(controls.is_pause_enabled),
                             "previous": bool(controls.is_previous_enabled), "next": bool(controls.is_next_enabled)},
            }}

    async def command(self, session_id, action):
        if action not in ACTIONS:
            raise ValueError("Unknown PC playback action.")
        async with self.lock:
            manager = await self._manager()
            if (not self.session or session_id != self.session_id
                    or manager.get_current_session() != self.session):
                raise RuntimeError("The media player changed. Try the control again.")
            controls = self.session.get_playback_info().controls
            attribute = {"previous": "is_previous_enabled", "next": "is_next_enabled",
                         "play": "is_play_enabled", "pause": "is_pause_enabled"}[action]
            if not getattr(controls, attribute):
                raise RuntimeError("This player does not support that playback control right now.")
            if not await getattr(self.session, ACTIONS[action])():
                raise RuntimeError("The player did not accept the playback control. Try again.")
            return {"accepted": True}


class MediaBridge:
    def __init__(self):
        self.available = os.name == "nt"
        self.start_lock = threading.Lock()
        self.ready = threading.Event()
        self.thread = self.loop = self.service = None
        self.error = None
        self.closed = False

    def _run(self):
        initialized = False
        try:
            from winrt.runtime import init_apartment, uninit_apartment, MTA
            init_apartment(MTA)
            initialized = True
            check_bindings()
            self.loop = asyncio.new_event_loop()
            asyncio.set_event_loop(self.loop)
            self.service = MediaService()
            self.ready.set()
            if not self.closed:
                self.loop.run_forever()
        except Exception as error:
            self.error = error
            self.ready.set()
        finally:
            if self.loop:
                pending = asyncio.all_tasks(self.loop)
                for task in pending:
                    task.cancel()
                if pending:
                    self.loop.run_until_complete(asyncio.gather(*pending, return_exceptions=True))
                self.loop.close()
            self.service = None
            if initialized:
                uninit_apartment()

    def _submit(self, operation, *args):
        with self.start_lock:
            if self.closed or not self.available:
                raise RuntimeError("Windows media controls are unavailable.")
            if self.thread is None:
                self.thread = threading.Thread(target=self._run, daemon=True, name="Windows media")
                self.thread.start()
        if not self.ready.wait(3) or self.error or not self.loop:
            raise RuntimeError("Windows media controls are unavailable. Try again later.")
        future = asyncio.run_coroutine_threadsafe(getattr(self.service, operation)(*args), self.loop)
        try:
            return future.result(timeout=4)
        except FutureTimeout:
            future.cancel()
            raise RuntimeError("The Windows media player took too long to respond.") from None

    def snapshot(self):
        return self._submit("snapshot")

    def command(self, session_id, action):
        return self._submit("command", session_id, action)

    def close(self):
        with self.start_lock:
            self.closed = True
        if self.loop and not self.loop.is_closed():
            try:
                self.loop.call_soon_threadsafe(self.loop.stop)
            except RuntimeError:
                pass
        if self.thread:
            self.thread.join(timeout=2)
