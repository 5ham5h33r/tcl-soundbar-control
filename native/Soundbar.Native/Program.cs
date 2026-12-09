using System.Text.Json;
using Soundbar.Native;
using System.Text.Json.Nodes;

Console.InputEncoding = new System.Text.UTF8Encoding(false);
Console.OutputEncoding = new System.Text.UTF8Encoding(false);
if (args.Contains("--self-test"))
{
    S55HProtocol.ValidateCommand(S55HProtocol.Query());
    S55HProtocol.ValidateCommand(S55HProtocol.Query(24));
    if (Convert.ToHexString(S55HProtocol.Query()) != "5243010500070006000100000000") throw new Exception("State query mismatch.");
    Console.WriteLine("{\"ok\":true,\"hardwareAccessed\":false}");
    return;
}
if (args.Length == 2 && args[0] == "--test-fixtures")
{
    using var fixtures = JsonDocument.Parse(File.ReadAllText(args[1]));
    int count = 0;
    foreach (var test in fixtures.RootElement.EnumerateArray())
    {
        var packet = test.GetProperty("packet").EnumerateArray().Select(x => x.GetByte()).ToArray();
        bool allowed = true;
        try { S55HProtocol.ValidateCommand(packet); } catch (ArgumentException) { allowed = false; }
        if (allowed != test.GetProperty("allowedCommand").GetBoolean()) throw new Exception("Command validation: " + test.GetProperty("name").GetString());
        var actual = JsonNode.Parse(JsonSerializer.Serialize(S55HProtocol.Decode(packet)));
        var expected = JsonNode.Parse(test.GetProperty("expectedState").GetRawText());
        if (!JsonNode.DeepEquals(actual, expected)) throw new Exception("Report decoding: " + test.GetProperty("name").GetString());
        count++;
    }
    Console.WriteLine(JsonSerializer.Serialize(new { passed = count, hardwareAccessed = false }));
    return;
}
var directory = args.Length > 0 ? args[0] : throw new ArgumentException("App data directory required.");
await using var controller = new NativeController(directory);
object outputLock = new();
List<Task> requests = [];
string? line;
while ((line = await Console.In.ReadLineAsync()) != null)
{
    if (line.Length > 8192) continue;
    using var document = JsonDocument.Parse(line);
    var request = document.RootElement.Clone();
    if (request.GetProperty("action").GetString() == "exit") break;
    requests.Add(Task.Run(async () =>
    {
        int id = request.GetProperty("id").GetInt32();
        object response;
        try { response = new { id, ok = true, data = await controller.Handle(request) }; }
        catch (Exception error) { response = new { id, ok = false, error = error is OperationCanceledException ? "Connection cancelled." : error.Message }; }
        lock (outputLock) Console.WriteLine(JsonSerializer.Serialize(response));
    }));
    requests.RemoveAll(task => task.IsCompleted);
}
await controller.Disconnect(final: true);
await Task.WhenAll(requests);
