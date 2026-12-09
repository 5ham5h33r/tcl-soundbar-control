using Windows.Media.Control;
using Windows.Storage.Streams;
using System.Windows.Media.Imaging;

namespace Soundbar.Desktop;

internal sealed record MediaState(string Id, string App, string Title, string Artist, bool Playing, bool Previous, bool PlayPause, bool Next, BitmapSource? Artwork, string SourceAppId = "");
internal sealed class MediaService
{
    readonly SemaphoreSlim gate = new(1, 1);
    GlobalSystemMediaTransportControlsSessionManager? manager;
    GlobalSystemMediaTransportControlsSession? session;
    string sessionId = "", artKey = "";
    DateTime artReadAt;
    BitmapSource? artwork;
    public async Task<MediaState?> Snapshot() => await Task.Run(async () =>
    {
        await gate.WaitAsync();
        try
        {
            manager ??= await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
            var current = manager.GetCurrentSession();
            if (current == null)
            {
                session = null;
                return null;
            }
            if (current != session)
            {
                session = current;
                sessionId = Guid.NewGuid().ToString("N");
                artKey = "";
                artwork = null;
            }
            var metadata = await current.TryGetMediaPropertiesAsync().AsTask().WaitAsync(TimeSpan.FromSeconds(3));
            if (manager.GetCurrentSession() != current || string.IsNullOrWhiteSpace(metadata?.Title))
                return null;
            var info = current.GetPlaybackInfo();
            var controls = info.Controls;
            var key = sessionId + metadata.Title + metadata.Artist + metadata.AlbumTitle;
            if (key != artKey || DateTime.UtcNow - artReadAt > TimeSpan.FromSeconds(artwork == null ? 3 : 30))
            {
                artKey = key;
                artReadAt = DateTime.UtcNow;
                artwork = null;
                if (metadata.Thumbnail != null)
                {
                    try
                    {
                        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(1));
                        using var stream = await metadata.Thumbnail.OpenReadAsync().AsTask(limit.Token);
                        if (stream.Size is > 0 and <= 2 * 1024 * 1024)
                        {
                            using var reader = new DataReader(stream.GetInputStreamAt(0));
                            var count = await reader.LoadAsync((uint)stream.Size);
                            var bytes = new byte[count];
                            reader.ReadBytes(bytes);
                            using var memory = new MemoryStream(bytes);
                            var image = new BitmapImage();
                            image.BeginInit();
                            image.CacheOption = BitmapCacheOption.OnLoad;
                            image.DecodePixelWidth = 96;
                            image.DecodePixelHeight = 96;
                            image.StreamSource = memory;
                            image.EndInit();
                            image.Freeze();
                            artwork = image;
                        }
                    }
                    catch (Exception e) when (e is not OutOfMemoryException) { artwork = null; }
                }
            }
            if (manager.GetCurrentSession() != current)
                return null;
            return new MediaState(sessionId, PlayerName(current.SourceAppUserModelId), metadata.Title[..Math.Min(512, metadata.Title.Length)], metadata.Artist[..Math.Min(256, metadata.Artist.Length)], info.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing, controls.IsPreviousEnabled, info.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing ? controls.IsPauseEnabled : controls.IsPlayEnabled, controls.IsNextEnabled, artwork, current.SourceAppUserModelId);
        }
        finally { gate.Release(); }
    });
    public async Task Command(string expectedId, string action) => await Task.Run(async () =>
    {
        await gate.WaitAsync();
        try
        {
            if (manager == null || session == null || expectedId != sessionId || manager.GetCurrentSession() != session)
                throw new InvalidOperationException("The media player changed. Try again.");
            var controls = session.GetPlaybackInfo().Controls;
            bool permitted = action switch
            {
                "previous" => controls.IsPreviousEnabled,
                "next" => controls.IsNextEnabled,
                "play" => controls.IsPlayEnabled,
                "pause" => controls.IsPauseEnabled,
                _ => false
            };
            if (!permitted)
                throw new InvalidOperationException("This player does not support that control right now.");
            bool accepted = action switch
            {
                "previous" => await session.TrySkipPreviousAsync(),
                "next" => await session.TrySkipNextAsync(),
                "play" => await session.TryPlayAsync(),
                "pause" => await session.TryPauseAsync(),
                _ => false
            };
            if (!accepted)
                throw new InvalidOperationException("The player did not accept the control. Try again.");
        }
        finally { gate.Release(); }
    });
    public async Task OpenApp(string expectedId)
    {
        var sourceId = await Task.Run(async () =>
        {
            await gate.WaitAsync();
            try
            {
                if (manager == null || session == null || expectedId != sessionId || manager.GetCurrentSession() != session)
                    throw new InvalidOperationException("The media player changed. Click its current track to open it.");
                return session.SourceAppUserModelId;
            }
            finally { gate.Release(); }
        });
        MediaAppLauncher.Open(sourceId);
    }
    static string PlayerName(string id)
    {
        foreach (var (marker, name) in new[] { ("spotify", "Spotify"), ("chrome", "Chrome"), ("msedge", "Edge"), ("firefox", "Firefox"), ("vlc", "VLC"), ("zunemusic", "Media Player"), ("applemusic", "Apple Music"), ("itunes", "iTunes") })
            if (id.Contains(marker, StringComparison.OrdinalIgnoreCase))
                return name;
        return "Media player";
    }
}
