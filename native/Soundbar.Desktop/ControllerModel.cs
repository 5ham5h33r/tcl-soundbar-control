using System.Net.Http;
using System.Text;
using Soundbar.Native;

namespace Soundbar.Desktop;

internal sealed class ControllerModel : IAsyncDisposable
{
    NativeController? native;
    readonly string dataDirectory;
    bool pollStarted;
    readonly bool suppressStartupReconnect;
    readonly SemaphoreSlim writes = new(1, 1);
    readonly Dictionary<string, (int value, DateTime until, string? session, long id)> pending = [];
    long settingId;
    readonly CancellationTokenSource lifetime = new();
    bool demo;
    readonly bool observe;
    const string DemoState = """{"volume":24,"source":3,"eq":1,"bass":0,"treble":0,"power":1,"mute":0,"dts":1,"night":0,"surround":1,"dialogue":0,"profile":0,"profiles":[true,false,true],"playing":1,"version":"Demo soundbar"}""";
    Dictionary<string, JsonElement>? demoValues;
    readonly HttpClient http = new() { Timeout = TimeSpan.FromSeconds(2) };
    Uri? observedBase;
    string? observedToken;
    int requestId;
    long appliedRevision;
    string? appliedInstance;
    string fingerprint = "";
    DateTime nextReconnect = DateTime.MaxValue;
    bool connecting;
    bool selecting;
    bool wanted;
    int connectionIntent;
    bool connectSubmitted;
    string? previousConnectSession;
    public event Action? Changed;
    public Dictionary<string, JsonElement> State { get; private set; } = [];
    public JsonElement Snapshot
    {
        get; private set;
    }
    public string Status { get; private set; } = "disconnected";
    public string? SessionId
    {
        get; private set;
    }
    public string? DeviceName
    {
        get; private set;
    }
    public string? SavedId
    {
        get; private set;
    }
    public bool AutoReconnect
    {
        get; private set;
    }
    public string Error { get; private set; } = "";
    public bool Connected => Status == "connected";
    public bool Demo => demo;
    public bool Observe => observe;
    public void EnterDemo()
    {
        if (Connected && !demo || observe || connecting)
            return;
        demo = true;
        AutoReconnect = false;
        State = JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(DemoState)!;
        Status = "connected";
        SessionId = "demo";
        pending.Clear();
        Error = "";
        Changed?.Invoke();
    }
    public async Task ExitDemo()
    {
        native ??= new NativeController(dataDirectory);
        demo = false;
        State.Clear();
        Status = "disconnected";
        SessionId = null;
        pending.Clear();
        await Refresh();
        nextReconnect = AutoReconnect ? DateTime.UtcNow.AddSeconds(3) : DateTime.MaxValue;
        EnsurePolling();
    }
    public void DemoDisconnect()
    {
        if (!demo)
            throw new InvalidOperationException("Demo mode required.");
        demoValues = new Dictionary<string, JsonElement>(State);
        State.Clear();
        Status = "disconnected";
        SessionId = null;
        pending.Clear();
        Changed?.Invoke();
    }
    public bool CanControl => Connected && !observe;
    public static readonly (int id, string name, string icon)[] Sources = [(1, "HDMI eARC", "tv"), (2, "Optical", "optical"), (3, "AUX", "cable"), (4, "USB", "usb"), (5, "Bluetooth", "bluetooth")];
    public static readonly (int id, string name, string icon)[] Modes = [(6, "Standard", "mode-standard"), (3, "Movie", "mode-movie"), (1, "Music", "mode-music"), (2, "Voice", "mode-voice"), (4, "Game", "mode-game"), (5, "Sports", "mode-sports")];
    public ControllerModel(bool demo, bool observe, string directory, bool suppressStartupReconnect = false)
    {
        this.suppressStartupReconnect = suppressStartupReconnect;
        dataDirectory = directory;
        this.demo = demo;
        this.observe = observe;
        if (demo)
        {
            Status = "connected";
            SessionId = "demo";
            DeviceName = "Demo soundbar";
            State = JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(DemoState)!;
        }
        else if (!observe)
            native = new NativeController(directory);
    }
    public int? Value(string name) => State.TryGetValue(name, out var value) && value.ValueKind == JsonValueKind.Number ? value.GetInt32() : null;
    public int? DisplayValue(string name) => pending.TryGetValue(name, out var p) && p.session == SessionId ? p.value : Value(name);
    public bool IsPending(string name) => pending.ContainsKey(name);
    public bool? ProfileStatus(int id) => id == 0 ? true : State.TryGetValue("profiles", out var p) && p.ValueKind == JsonValueKind.Array && p.GetArrayLength() >= id && p[id - 1].ValueKind is JsonValueKind.True or JsonValueKind.False ? p[id - 1].GetBoolean() : null;
    public bool ProfileAvailable(int id) => ProfileStatus(id) != false;
    public string SourceName => Connected ? Sources.FirstOrDefault(x => x.id == Value("source")).name ?? "Waiting for input" : "Not connected";
    public string ModeName => Modes.FirstOrDefault(x => x.id == Value("eq")).name ?? "--";
    public string SourceIcon => Sources.FirstOrDefault(x => x.id == Value("source")).icon ?? "source";
    public string ModeIcon => Modes.FirstOrDefault(x => x.id == Value("eq")).icon ?? "mode-standard";
    public async Task Start(bool allowReconnect = true)
    {
        if (demo)
        {
            Changed?.Invoke();
            return;
        }
        await Refresh();
        wanted = allowReconnect && AutoReconnect && !observe && !suppressStartupReconnect;
        if (wanted)
            nextReconnect = DateTime.UtcNow.AddSeconds(3);
        EnsurePolling();
    }
    public void AllowAutomaticReconnect()
    {
        if (demo || observe || suppressStartupReconnect)
            return;
        wanted = AutoReconnect && SavedId != null;
        if (wanted && !Connected)
            nextReconnect = DateTime.UtcNow.AddSeconds(3);
    }
    void EnsurePolling()
    {
        if (pollStarted)
            return;
        pollStarted = true;
        _ = Poll();
    }
    async Task Poll()
    {
        while (!lifetime.IsCancellationRequested)
        {
            try
            {
                await Task.Delay(350, lifetime.Token);
                await Refresh();
                bool expired = false;
                foreach (var key in pending.Keys.ToArray())
                    if (pending[key].until < DateTime.UtcNow)
                    {
                        pending.Remove(key);
                        expired = true;
                    }
                if (expired)
                    Changed?.Invoke();
                if (!selecting && wanted && AutoReconnect && SavedId != null && !Connected && !connecting && DateTime.UtcNow >= nextReconnect)
                {
                    nextReconnect = DateTime.UtcNow.AddSeconds(3);
                    _ = Connect();
                }
            }
            catch (OperationCanceledException) { break; }
            catch (Exception e) { SetError(e.Message); }
        }
    }
    async Task<JsonElement> Handle(object request)
    {
        if (native == null)
            throw new InvalidOperationException("This preview is display-only.");
        var element = JsonSerializer.SerializeToElement(request);
        return await Task.Run(async () => JsonSerializer.SerializeToElement(await native.Handle(element)));
    }
    public async Task Refresh()
    {
        if (demo)
            return;
        var snapshot = observe ? await ObserveSnapshot() : await Handle(new
        {
            action = "snapshot"
        });
        if (demo)
            return;
        Apply(snapshot);
    }
    void Apply(JsonElement snapshot)
    {
        if (connecting && (!connectSubmitted || previousConnectSession != null && snapshot.GetProperty("sessionId").GetString() == previousConnectSession))
            return;
        var instance = snapshot.GetProperty("instanceId").GetString();
        var revision = snapshot.GetProperty("revision").GetInt64();
        if (instance == appliedInstance && revision < appliedRevision)
            return;
        appliedInstance = instance;
        appliedRevision = revision;
        Snapshot = snapshot.Clone();
        var oldSession = SessionId;
        var wasConnected = Connected;
        Status = snapshot.GetProperty("status").GetString()!;
        if (connecting && Status != "connected")
            Status = "connecting";
        SessionId = snapshot.GetProperty("sessionId").GetString();
        State = JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(snapshot.GetProperty("state").GetRawText())!;
        var info = snapshot.GetProperty("info");
        DeviceName = info.GetProperty("rememberedName").GetString();
        SavedId = info.GetProperty("savedId").GetString();
        AutoReconnect = info.GetProperty("autoReconnect").GetBoolean();
        if (wasConnected && !Connected && wanted && AutoReconnect && !connecting)
            nextReconnect = DateTime.UtcNow.AddSeconds(3);
        var reportedError = info.GetProperty("error").GetString();
        if (!string.IsNullOrWhiteSpace(reportedError))
            Error = reportedError;
        else if (Connected && oldSession != SessionId)
            Error = "";
        if (oldSession != SessionId || !Connected)
            pending.Clear();
        foreach (var key in pending.Keys.ToArray())
            if (Value(key) == pending[key].value)
                pending.Remove(key);
        var changed = Status + SessionId + JsonSerializer.Serialize(State) + Error + AutoReconnect + pending.Count + snapshot.GetProperty("lastReport").GetRawText() + snapshot.GetProperty("logs").GetArrayLength();
        if (changed != fingerprint)
        {
            fingerprint = changed;
            Changed?.Invoke();
        }
    }
    public void SetError(string error)
    {
        Error = error;
        Changed?.Invoke();
    }
    public void ClearError()
    {
        Error = "";
        Changed?.Invoke();
    }
    public async Task Connect(string? deviceId = null)
    {
        if (demo)
        {
            if (demoValues != null)
                State = new Dictionary<string, JsonElement>(demoValues);
            Status = "connected";
            SessionId = "demo";
            Changed?.Invoke();
            return;
        }
        if (observe)
            return;
        var intent = ++connectionIntent;
        var id = Interlocked.Increment(ref requestId);
        previousConnectSession = SessionId;
        connectSubmitted = false;
        connecting = true;
        wanted = true;
        Status = "connecting";
        State.Clear();
        SessionId = null;
        pending.Clear();
        nextReconnect = DateTime.MaxValue;
        ClearError();
        try
        {
            if (await FindInstalledOwner())
                throw new InvalidOperationException("Another soundbar controller is already connected. Exit it from its tray menu, then connect again.");
            if (intent != connectionIntent)
                return;
            connectSubmitted = true;
            var operation = deviceId == null ? Handle(new
            {
                id,
                action = "connect"
            }) : Handle(new
            {
                id,
                action = "connect",
                deviceId
            });
            await Refresh();
            var result = await operation;
            if (intent == connectionIntent)
                Apply(result);
        }
        catch (Exception e) { if (intent == connectionIntent) SetError(e.Message); }
        finally { if (intent == connectionIntent) { connecting = false; connectSubmitted = false; previousConnectSession = null; await Refresh(); if (wanted && AutoReconnect && !Connected) nextReconnect = DateTime.UtcNow.AddSeconds(3); } }
    }
    public async Task Disconnect()
    {
        if (demo)
        {
            DemoDisconnect();
            return;
        }
        if (observe)
            return;
        var intent = ++connectionIntent;
        connecting = false;
        connectSubmitted = false;
        previousConnectSession = null;
        wanted = false;
        nextReconnect = DateTime.MaxValue;
        Status = "disconnected";
        State.Clear();
        SessionId = null;
        pending.Clear();
        Changed?.Invoke();
        try
        {
            var snapshot = await Handle(new
            {
                id = Interlocked.Increment(ref requestId),
                action = "disconnect"
            });
            if (intent == connectionIntent)
                Apply(snapshot);
        }
        catch (Exception e) { if (intent == connectionIntent) SetError(e.Message); }
    }
    public async Task BeginSelection()
    {
        selecting = true;
        if (connecting)
            await Disconnect();
    }
    public void EndSelection()
    {
        selecting = false;
        AllowAutomaticReconnect();
    }
    public async Task<JsonElement[]> Scan()
    {
        if (demo)
            return [JsonSerializer.SerializeToElement(new { id = "demo", name = "Demo soundbar", nearby = true, saved = true })];
        if (observe)
            return [];
        return (await Handle(new
        {
            action = "scan"
        })).EnumerateArray().Select(x => x.Clone()).ToArray();
    }
    public async Task Preferences(bool auto)
    {
        if (demo || observe)
            return;
        Apply(await Handle(new
        {
            action = "preferences",
            autoReconnect = auto
        }));
        wanted = auto;
        nextReconnect = auto && !Connected ? DateTime.UtcNow.AddSeconds(3) : DateTime.MaxValue;
    }
    public async Task Forget()
    {
        if (demo || observe)
            return;
        ++connectionIntent;
        connecting = false;
        connectSubmitted = false;
        previousConnectSession = null;
        wanted = false;
        nextReconnect = DateTime.MaxValue;
        Apply(await Handle(new
        {
            id = Interlocked.Increment(ref requestId),
            action = "forget"
        }));
    }
    public async Task Set(string key, int value)
    {
        var command = key switch
        {
            "volume" => 2,
            "profile" => 3,
            "bass" => 4,
            "treble" => 5,
            "mute" => 14,
            "source" => 15,
            "eq" => 17,
            "dts" => 18,
            "night" => 19,
            "surround" => 20,
            "dialogue" => 22,
            _ => throw new ArgumentException("Unknown setting.")
        };
        if (demo)
        {
            State[key] = JsonSerializer.SerializeToElement(value);
            Changed?.Invoke();
            return;
        }
        var expectedSession = SessionId;
        if (!CanControl || expectedSession == null)
            return;
        Error = "";
        var ticket = Interlocked.Increment(ref settingId);
        pending[key] = (value, DateTime.UtcNow.AddSeconds(6), expectedSession, ticket);
        Changed?.Invoke();
        try
        {
            await Write(S55HProtocol.Frame(command, value), expectedSession);
        }
        catch (Exception e) { if (pending.TryGetValue(key, out var request) && request.id == ticket) pending.Remove(key); SetError(e.Message); }
    }
    public Task Toggle(string key) => Value(key).HasValue ? Set(key, Value(key) == 1 ? 0 : 1) : Task.CompletedTask;
    public async Task Control(int command)
    {
        if (command is 7 or 8 or 13 && Value("source") is not (4 or 5))
            return;
        if (demo)
        {
            if (command is 11 or 12)
                await Set("volume", Math.Clamp((Value("volume") ?? 0) + (command == 11 ? 1 : -1), 0, 100));
            else if (command is 13 or 6)
            {
                var key = command == 13 ? "playing" : "power";
                State[key] = JsonSerializer.SerializeToElement(Value(key) == 1 ? 0 : 1);
                Changed?.Invoke();
            }
            return;
        }
        if (!CanControl || SessionId == null)
            return;
        Error = "";
        try
        {
            await Write(S55HProtocol.Frame(command), SessionId);
        }
        catch (Exception e) { SetError(e.Message); }
    }
    public async Task Query()
    {
        if (!CanControl || demo || SessionId == null)
            return;
        try
        {
            await Write(S55HProtocol.Query(), SessionId);
        }
        catch (Exception e) { SetError(e.Message); }
    }
    async Task Write(byte[] packet, string expectedSession)
    {
        await writes.WaitAsync(lifetime.Token);
        try
        {
            if (!Connected || expectedSession != SessionId)
                throw new InvalidOperationException("The soundbar connection changed. Try the control again.");
            Apply(await Handle(new
            {
                action = "write",
                packet = packet.Select(x => (int)x).ToArray(),
                sessionId = expectedSession
            }));
        }
        finally { writes.Release(); }
    }
    async Task<bool> FindInstalledOwner()
    {
        // A preview must never compete with the owner's working native session.
        for (var port = 4173; port <= 4182; port++)
        {
            try
            {
                using var probe = new CancellationTokenSource(180);
                var root = new Uri($"http://127.0.0.1:{port}/");
                using var info = JsonDocument.Parse(await http.GetStringAsync(new Uri(root, "app-info.json"), probe.Token));
                if (!info.RootElement.TryGetProperty("bluetoothToken", out var token))
                    continue;
                var request = new HttpRequestMessage(HttpMethod.Get, new Uri(root, "bluetooth-state"));
                request.Headers.Add("X-App-Token", token.GetString());
                using var response = await http.SendAsync(request, probe.Token);
                using var state = JsonDocument.Parse(await response.Content.ReadAsStringAsync(probe.Token));
                if (state.RootElement.GetProperty("status").GetString() is "connected" or "connecting")
                    return true;
            }
            catch (Exception e) when (e is HttpRequestException or OperationCanceledException or JsonException or KeyNotFoundException) { }
        }
        return false;
    }
    async Task<JsonElement> ObserveSnapshot()
    {
        if (observedBase == null)
        {
            observedBase = new Uri("http://127.0.0.1:4174/");
            using var info = JsonDocument.Parse(await http.GetStringAsync(new Uri(observedBase, "app-info.json")));
            observedToken = info.RootElement.GetProperty("bluetoothToken").GetString();
        }
        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(observedBase, "bluetooth-state"));
        request.Headers.Add("X-App-Token", observedToken);
        using var response = await http.SendAsync(request);
        response.EnsureSuccessStatusCode();
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return document.RootElement.Clone();
    }
    public async ValueTask DisposeAsync()
    {
        lifetime.Cancel();
        if (native != null)
            await Task.Run(async () => await native.DisposeAsync());
        http.Dispose();
    }
}
