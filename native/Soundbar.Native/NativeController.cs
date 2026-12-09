using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Windows.Devices.Bluetooth;
using Windows.Devices.Bluetooth.Advertisement;
using Windows.Devices.Bluetooth.GenericAttributeProfile;
using Windows.Storage.Streams;

namespace Soundbar.Native;

internal sealed record SavedDevice(ulong Address, string Name, string AddressType, string? WindowsId = null)
{
    public string Id => Convert.ToHexString(SHA256.HashData(BitConverter.GetBytes(Address)))[..16];
}
internal sealed record NativeSettings(SavedDevice? Saved, bool AutoReconnect);

internal sealed class NativeController : IAsyncDisposable
{
    readonly object sync = new();
    readonly SemaphoreSlim operation = new(1, 1);
    readonly string settingsFile;
    readonly List<object> logs = [];
    readonly Dictionary<string, object> state = [];
    readonly List<byte> incoming = [];
    readonly Dictionary<string, SavedDevice> discovered = [];
    SavedDevice? saved;
    bool autoReconnect;
    string status = "disconnected", error = "";
    string? sessionId, lastReport;
    volatile int generation;
    int latestTransitionRequest, connectedGeneration;
    bool stopping;
    long revision;
    readonly string instanceId = Guid.NewGuid().ToString("N");
    CancellationTokenSource? connectionCancellation;
    BluetoothLEDevice? device;
    GattSession? session;
    GattDeviceService? service;
    GattCharacteristic? writer, notification;
    TaskCompletionSource<bool>? reportReady;
    Windows.Foundation.TypedEventHandler<GattCharacteristic, GattValueChangedEventArgs>? valueHandler;
    Windows.Foundation.TypedEventHandler<GattSession, GattSessionStatusChangedEventArgs>? sessionHandler;

    public NativeController(string directory)
    {
        Directory.CreateDirectory(directory);
        settingsFile = Path.Combine(directory, "native-soundbar.json");
        if (File.Exists(settingsFile))
        {
            try
            {
                var settings = JsonSerializer.Deserialize<NativeSettings>(File.ReadAllText(settingsFile));
                saved = settings?.Saved; autoReconnect = settings?.AutoReconnect == true;
            }
            catch (JsonException) { error = "Saved connection settings could not be read. Select your soundbar again."; }
        }
        else MigrateBrowserChoice(directory);
        if (saved != null) discovered[saved.Id] = saved;
        Log("info", "Windows native Bluetooth is ready. No browser Bluetooth permission is required.");
    }
    internal static bool IsSoundbar(string name) => Regex.IsMatch(name, @"^tcl_.*S55H", RegexOptions.IgnoreCase);
    void MigrateBrowserChoice(string directory)
    {
        // Migrate only the owner's explicit previous device choice, never a guessed neighboring device.
        foreach (var browser in new[] { "Chrome", "Edge" })
        {
            var preferences = Path.Combine(directory, browser, "Default", "Preferences");
            if (!File.Exists(preferences)) continue;
            try
            {
                using var document = JsonDocument.Parse(File.ReadAllText(preferences));
                var choices = document.RootElement.GetProperty("profile").GetProperty("content_settings")
                    .GetProperty("exceptions").GetProperty("bluetooth_chooser_data");
                var candidates = new List<SavedDevice>();
                foreach (var origin in choices.EnumerateObject())
                {
                    if (!Regex.IsMatch(origin.Name, @"^http://localhost:417[3-9],\*$|^http://localhost:418[0-2],\*$")) continue;
                    var selected = origin.Value.GetProperty("setting").GetProperty("chosen-objects");
                    var objects = selected.ValueKind == JsonValueKind.Array ? selected.EnumerateArray().ToArray() : [selected];
                    foreach (var item in objects)
                    {
                        var name = item.GetProperty("name").GetString() ?? "";
                        if (!IsSoundbar(name)) continue;
                        var address = Convert.ToUInt64(item.GetProperty("device-address").GetString()!.Replace(":", ""), 16);
                        candidates.Add(new(address, name, "random"));
                    }
                }
                if (candidates.Select(x => x.Address).Distinct().Count() == 1) { saved = candidates[0]; Save(); return; }
            }
            catch (Exception exception) when (exception is IOException or JsonException or KeyNotFoundException or FormatException) { }
        }
    }
    void Save()
    {
        var temporary = settingsFile + ".tmp";
        File.WriteAllText(temporary, JsonSerializer.Serialize(new NativeSettings(saved, autoReconnect)));
        File.Move(temporary, settingsFile, true);
    }
    void Log(string direction, string message)
    {
        lock (sync)
        {
            logs.Add(new { time = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ"), direction, message });
            if (logs.Count > 300) logs.RemoveAt(0);
        }
    }
    public object Snapshot()
    {
        lock (sync) return new
        {
            revision = ++revision,
            instanceId,
            status,
            state = new Dictionary<string, object>(state),
            logs = logs.ToArray(),
            lastReport,
            sessionId,
            info = new { rememberedName = saved?.Name, savedId = saved?.Id, autoReconnect, error, transport = "Windows native GATT" }
        };
    }
    public async Task<object> Handle(JsonElement request)
    {
        switch (request.GetProperty("action").GetString())
        {
            case "snapshot": return Snapshot();
            case "scan": return await Scan();
            case "connect":
                await Connect(request.TryGetProperty("deviceId", out var id) ? id.GetString() : null, request.GetProperty("id").GetInt32());
                return Snapshot();
            case "disconnect": await Disconnect(request.GetProperty("id").GetInt32()); return Snapshot();
            case "write":
                var packet = request.GetProperty("packet").EnumerateArray().Select(x => x.GetByte()).ToArray();
                S55HProtocol.ValidateCommand(packet);
                await Write(packet, request.GetProperty("sessionId").GetString());
                return Snapshot();
            case "preferences":
                lock (sync) { autoReconnect = request.GetProperty("autoReconnect").GetBoolean(); Save(); }
                return Snapshot();
            case "forget":
                await Disconnect(request.GetProperty("id").GetInt32());
                lock (sync) { if (request.GetProperty("id").GetInt32() != latestTransitionRequest) throw new OperationCanceledException(); saved = null; discovered.Clear(); error = ""; Save(); }
                return Snapshot();
            default: throw new ArgumentException("Unknown native Bluetooth action.");
        }
    }
    async Task<object> Scan()
    {
        SavedDevice? selected;
        lock (sync) selected = saved;
        var found = await NativeDeviceDiscovery.Scan(selected, CancellationToken.None);
        lock (sync)
        {
            foreach (var item in found) discovered[item.Device.Id] = item.Device;
            var results = found.ToList();
            var refreshed = selected == null ? null : NativeDeviceDiscovery.MatchSaved(found, selected);
            if (selected != null && results.All(x => x.Device.Id != selected.Id) && refreshed == null)
                results.Add(new(selected, false));
            return results.Select(x => new
            {
                id = x.Device.Id, name = x.Device.Name, nearby = x.Present,
                saved = selected?.Id == x.Device.Id || refreshed?.Id == x.Device.Id,
                connected = status == "connected" && selected?.Id == x.Device.Id
            }).ToArray();
        }
    }
    async Task<BluetoothLEDevice?> OpenDevice(SavedDevice target, CancellationToken token)
    {
        if (!string.IsNullOrEmpty(target.WindowsId))
        {
            try
            {
                var known = await BluetoothLEDevice.FromIdAsync(target.WindowsId).AsTask(token).WaitAsync(TimeSpan.FromSeconds(4), token);
                if (known != null)
                {
                    if (known.BluetoothAddress == target.Address || known.Name.Equals(target.Name, StringComparison.OrdinalIgnoreCase)) return known;
                    known.Dispose();
                }
            }
            catch (Exception exception) when (exception is IOException or TimeoutException or ArgumentException or System.Runtime.InteropServices.COMException)
            { Log("info", "The Windows device record needs rediscovery; trying the saved address."); }
        }
        return target.AddressType is "public" or "random"
            ? await BluetoothLEDevice.FromBluetoothAddressAsync(target.Address, target.AddressType == "public" ? BluetoothAddressType.Public : BluetoothAddressType.Random).AsTask(token).WaitAsync(TimeSpan.FromSeconds(8), token)
            : await BluetoothLEDevice.FromBluetoothAddressAsync(target.Address).AsTask(token).WaitAsync(TimeSpan.FromSeconds(8), token);
    }
    int CancelCurrent(int? requestId = null, bool final = false)
    {
        CancellationTokenSource? previous;
        int current;
        lock (sync)
        {
            if (!final && (stopping || requestId < latestTransitionRequest)) throw new OperationCanceledException();
            if (final) stopping = true;
            if (requestId.HasValue) latestTransitionRequest = requestId.Value;
            current = ++generation; previous = connectionCancellation;
        }
        try { previous?.Cancel(); } catch (ObjectDisposedException) { }
        return current;
    }
    async Task Connect(string? deviceId, int requestId)
    {
        SavedDevice target;
        lock (sync)
        {
            target = deviceId != null && discovered.TryGetValue(deviceId, out var selected) ? selected
                : deviceId == null && saved != null ? saved : throw new ArgumentException("Select your soundbar first.");
            if (!IsSoundbar(target.Name)) throw new ArgumentException("Only the S55H control device is supported.");
        }
        int current = CancelCurrent(requestId);
        await operation.WaitAsync();
        try
        {
            if (current != generation) throw new OperationCanceledException();
            await CloseCurrent();
            using var cancellation = new CancellationTokenSource(TimeSpan.FromSeconds(30));
            lock (sync) { connectionCancellation = cancellation; saved = target; Save(); error = ""; status = "connecting"; }
            var token = cancellation.Token;
            Exception? failure = null;
            bool discoveryRefreshed = false;
            for (int attempt = 1; attempt <= 3; attempt++)
            {
                token.ThrowIfCancellationRequested();
                try
                {
                    Log("info", $"Opening Windows native control session ({attempt}/3).");
                    var resolved = await NativeDeviceDiscovery.Resolve<BluetoothLEDevice>(target, OpenDevice,
                        discoveryRefreshed ? null : async (selected, cancellationToken) =>
                        {
                            discoveryRefreshed = true;
                            Log("info", "The saved device is missing from Windows' current cache. Refreshing control discovery once.");
                            var found = await NativeDeviceDiscovery.Scan(selected, cancellationToken);
                            lock (sync) foreach (var item in found) discovered[item.Device.Id] = item.Device;
                            return found;
                        }, token);
                    target = resolved.Target;
                    device = resolved.Device;
                    if (device == null) throw new IOException("The soundbar's control device isn't currently visible to Windows. Keep it awake and close any other soundbar controller, then try again.");
                    session = await GattSession.FromDeviceIdAsync(device.BluetoothDeviceId).AsTask(token).WaitAsync(TimeSpan.FromSeconds(8), token);
                    sessionHandler = (sender, change) =>
                    {
                        Log("info", "Windows GATT session: " + change.Status + "; " + change.Error + ".");
                        if (change.Status == GattSessionStatus.Closed)
                        {
                            bool lost = false;
                            lock (sync) if (current == generation && status == "connected")
                            {
                                status = "disconnected"; state.Clear(); sessionId = null;
                                error = "The soundbar's control connection ended."; lost = true;
                            }
                            // Release a dead session before any opt-in reconnect can replace it.
                            if (lost) _ = Task.Run(async () =>
                            {
                                await operation.WaitAsync();
                                try { if (current == generation) await CloseCurrent(); }
                                finally { operation.Release(); }
                            });
                        }
                    };
                    session.SessionStatusChanged += sessionHandler;
                    session.MaintainConnection = true;
                    GattDeviceServicesResult? services = null;
                    foreach (var uuid in new[] { S55HProtocol.Service, S55HProtocol.AlternateService })
                    {
                        services = await device.GetGattServicesForUuidAsync(uuid, BluetoothCacheMode.Uncached)
                            .AsTask(token).WaitAsync(TimeSpan.FromSeconds(12), token);
                        if (services.Status == GattCommunicationStatus.Success && services.Services.Count > 0) break;
                        foreach (var other in services.Services) other.Dispose();
                    }
                    if (services?.Status != GattCommunicationStatus.Success || services.Services.Count == 0)
                        throw new IOException("Windows could not open the soundbar's control service.");
                    service = services.Services[0];
                    foreach (var other in services.Services.Skip(1)) other.Dispose();
                    var writeResult = await service.GetCharacteristicsForUuidAsync(S55HProtocol.Writer, BluetoothCacheMode.Uncached).AsTask(token).WaitAsync(TimeSpan.FromSeconds(8), token);
                    var notifyResult = await service.GetCharacteristicsForUuidAsync(S55HProtocol.Notifier, BluetoothCacheMode.Uncached).AsTask(token).WaitAsync(TimeSpan.FromSeconds(8), token);
                    if (writeResult.Status != GattCommunicationStatus.Success || notifyResult.Status != GattCommunicationStatus.Success
                        || writeResult.Characteristics.Count == 0 || notifyResult.Characteristics.Count == 0)
                        throw new IOException("Windows could not open the control characteristics.");
                    writer = writeResult.Characteristics[0]; notification = notifyResult.Characteristics[0];
                    reportReady = new(TaskCreationOptions.RunContinuationsAsynchronously);
                    valueHandler = (_, value) => Receive(current, value.CharacteristicValue);
                    notification.ValueChanged += valueHandler;
                    var subscribed = await notification.WriteClientCharacteristicConfigurationDescriptorAsync(GattClientCharacteristicConfigurationDescriptorValue.Notify)
                        .AsTask(token).WaitAsync(TimeSpan.FromSeconds(8), token);
                    if (subscribed != GattCommunicationStatus.Success) throw new IOException("Windows could not subscribe to soundbar reports.");
                    await Task.Delay(400, token);
                    await Send(S55HProtocol.Query(), token);
                    await reportReady.Task.WaitAsync(TimeSpan.FromSeconds(4), token);
                    lock (sync) { status = "connected"; connectedGeneration = current; sessionId = Guid.NewGuid().ToString("N"); error = ""; saved = target with { Address = device.BluetoothAddress, WindowsId = device.DeviceId }; discovered[saved.Id] = saved; Save(); }
                    Log("info", "Windows control session ready; live soundbar state received.");
                    // Version is informative; a version query never changes sound settings.
                    await Send(S55HProtocol.Query(24), token);
                    return;
                }
                catch (OperationCanceledException) when (token.IsCancellationRequested) { throw; }
                catch (Exception exception) when (exception is IOException or TimeoutException or System.Runtime.InteropServices.COMException)
                {
                    failure = exception; Log("error", exception.GetType().Name + ": " + exception.Message);
                    await CloseCurrent();
                    if (attempt < 3) { lock (sync) status = "reconnecting"; await Task.Delay(attempt * 1000, token); }
                }
            }
            throw new IOException(failure?.Message ?? "Windows could not establish the soundbar control connection. Try again when its control device is available.", failure);
        }
        catch (Exception exception)
        {
            await CloseCurrent();
            lock (sync) if (current == generation) { status = "disconnected"; error = exception is OperationCanceledException ? (current == generation ? "Windows control setup timed out. Try Connect again." : "") : exception.Message; }
            throw;
        }
        finally { lock (sync) if (current == generation) connectionCancellation = null; operation.Release(); }
    }
    void Receive(int current, IBuffer value)
    {
        using var reader = DataReader.FromBuffer(value);
        var bytes = new byte[reader.UnconsumedBufferLength]; reader.ReadBytes(bytes);
        lock (sync)
        {
            if (current != generation || status == "disconnected") return;
            Log("rx", Convert.ToHexString(bytes).ToLowerInvariant().Chunk(2).Select(x => new string(x)).Aggregate("", (a, b) => a.Length == 0 ? b : a + " " + b));
            incoming.AddRange(bytes);
            if (incoming.Count > 4096) incoming.RemoveRange(0, incoming.Count - 2048);
            while (incoming.Count >= 8)
            {
                if (incoming[0] != 82 || incoming[1] != 67) { incoming.RemoveAt(0); continue; }
                int length = 8 + (incoming[6] << 8 | incoming[7]);
                if (length is < 10 or > 1032) { incoming.RemoveAt(0); continue; }
                if (incoming.Count < length) break;
                var packet = incoming.Take(length).ToArray();
                if (!S55HProtocol.ValidFrame(packet)) { incoming.RemoveAt(0); continue; }
                incoming.RemoveRange(0, length);
                var update = S55HProtocol.Decode(packet);
                if (update.Count == 0) continue;
                foreach (var entry in update) state[entry.Key] = entry.Value;
                lastReport = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ");
                if (state.ContainsKey("volume") && state.ContainsKey("source")) reportReady?.TrySetResult(true);
            }
        }
    }
    async Task Send(byte[] packet, CancellationToken token)
    {
        if (writer == null) throw new IOException("Control connection is unavailable.");
        using var data = new DataWriter(); data.WriteBytes(packet);
        var result = await writer.WriteValueWithResultAsync(data.DetachBuffer(), GattWriteOption.WriteWithResponse)
            .AsTask(token).WaitAsync(TimeSpan.FromSeconds(6), token);
        if (result.Status != GattCommunicationStatus.Success) throw new IOException("Windows GATT write failed: " + result.Status + ".");
        Log("tx", string.Join(" ", packet.Select(x => x.ToString("x2"))));
        await Task.Delay(150, token);
    }
    async Task Write(byte[] packet, string? expectedSession)
    {
        await operation.WaitAsync();
        try
        {
            lock (sync) if (status != "connected" || connectedGeneration != generation || sessionId == null || expectedSession != sessionId)
                throw new InvalidOperationException("The control session changed. Reconnect before sending commands.");
            try { await Send(packet, CancellationToken.None); }
            catch { await CloseCurrent(); lock (sync) { status = "disconnected"; error = "The control command failed. Reconnect to try again."; } throw; }
        }
        finally { operation.Release(); }
    }
    async Task CloseCurrent()
    {
        var oldNotification = notification; notification = null; writer = null;
        if (oldNotification != null && valueHandler != null) oldNotification.ValueChanged -= valueHandler;
        valueHandler = null;
        if (session != null && sessionHandler != null) session.SessionStatusChanged -= sessionHandler;
        sessionHandler = null;
        if (oldNotification != null) try
            {
                await oldNotification.WriteClientCharacteristicConfigurationDescriptorAsync(GattClientCharacteristicConfigurationDescriptorValue.None)
                    .AsTask().WaitAsync(TimeSpan.FromSeconds(1));
            }
            catch { }
        if (session != null) { session.MaintainConnection = false; session.Dispose(); session = null; }
        service?.Dispose(); service = null; device?.Dispose(); device = null;
        lock (sync) { state.Clear(); incoming.Clear(); connectedGeneration = 0; sessionId = null; lastReport = null; reportReady = null; }
    }
    public async Task Disconnect(int? requestId = null, bool final = false)
    {
        int current = CancelCurrent(requestId, final);
        await operation.WaitAsync();
        try { if (current == generation) { await CloseCurrent(); lock (sync) { status = "disconnected"; error = ""; } } }
        finally { operation.Release(); }
    }
    public async ValueTask DisposeAsync() { await Disconnect(final: true); }
}
