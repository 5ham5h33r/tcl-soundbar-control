using System.Text;

namespace Soundbar.Native;

// Original protocol implementation. See docs/PROTOCOL.md; no application source is copied.
internal static class S55HProtocol
{
    internal static readonly Guid Service = Guid.Parse("0000f500-0000-1000-8000-00805f9b34fb");
    internal static readonly Guid AlternateService = Guid.Parse("e49a25f8-f69a-11e8-8eb2-f2801f1b9fd1");
    internal static readonly Guid Writer = Guid.Parse("e49a25e0-f69a-11e8-8eb2-f2801f1b9fd1");
    internal static readonly Guid Notifier = Guid.Parse("e49a28e1-f69a-11e8-8eb2-f2801f1b9fd1");
    internal static byte[] Query(int command = 1) => Frame(command, 0, command == 1 ? 5 : 1);
    internal static byte[] Frame(int command, int value = 0, int type = 1)
    {
        byte[] data = [82, 67, 1, (byte)type, 0, 0, 0, 6, 0, (byte)command, 0, (byte)(value & 255), 0, 0];
        data[5] = (byte)(data.Skip(6).Sum(x => (int)x) & 255);
        return data;
    }
    internal static bool ValidFrame(byte[] data) => data.Length >= 10 && data[0] == 82 && data[1] == 67
        && data[2] is 1 or 2 && 8 + (data[6] << 8 | data[7]) == data.Length
        && (data.Skip(6).Sum(x => (int)x) & 255) == data[5];
    internal static void ValidateCommand(byte[] data)
    {
        if (data.Length != 14 || !ValidFrame(data) || data[2] != 1 || data[4] != 0 || data[8] != 0
            || data[10] != 0 || data[12] != 0 || data[13] != 0)
            throw new ArgumentException("Invalid S55H command.");
        int command = data[9], value = data[11];
        bool valid = data[3] == 5 ? command == 1 && value == 0 : data[3] == 1 && (command switch
        {
            2 => value <= 100,
            3 => value <= 3,
            4 or 5 => unchecked((sbyte)value) is >= -6 and <= 6,
            14 or 18 or 19 or 20 or 22 => value <= 1,
            15 => value is >= 1 and <= 5,
            17 => value is >= 1 and <= 6,
            6 or 7 or 8 or 10 or 11 or 12 or 13 or 16 or 24 => value == 0,
            _ => false
        });
        if (!valid) throw new ArgumentException("Unsupported S55H command or value.");
    }
    internal static Dictionary<string, object> Decode(byte[] packet)
    {
        Dictionary<string, object> state = [];
        if (!ValidFrame(packet)) return state;
        void Set(string name, int value)
        {
            if (name is "bass" or "treble") value = unchecked((sbyte)value);
            bool valid = name switch
            {
                "volume" => value is >= 0 and <= 100,
                "bass" or "treble" => value is >= -6 and <= 6,
                "source" => value is >= 1 and <= 5,
                "eq" => value is >= 1 and <= 6,
                "profile" or "power" => value is >= 0 and <= 3,
                _ => value is 0 or 1
            };
            if (valid) state[name] = value;
        }
        if (packet[3] == 5 && packet.Length >= 15)
        {
            foreach (var (name, offset) in new (string, int)[] { ("volume", 10), ("profile", 11), ("bass", 12), ("treble", 13), ("power", 14) }) Set(name, packet[offset]);
            if (packet.Length >= 38)
            {
                foreach (var (name, offset) in new (string, int)[] { ("playing", 21), ("mute", 22), ("source", 23), ("eq", 25), ("dts", 26), ("night", 27), ("surround", 28), ("dialogue", 30) }) Set(name, packet[offset]);
                state["profiles"] = new[] { packet[33] == 1, packet[34] == 1, packet[35] == 1 };
            }
        }
        else if (packet[3] == 1 && packet.Length >= 12)
        {
            var fields = new Dictionary<int, string> { [0x84] = "volume", [0x85] = "profile", [0x86] = "bass", [0x87] = "treble", [0x88] = "power", [0x8f] = "playing", [0x90] = "mute", [0x91] = "source", [0x93] = "eq", [0x94] = "dts", [0x95] = "night", [0x96] = "surround", [0x98] = "dialogue" };
            if (fields.TryGetValue(packet[9], out var name)) Set(name, packet[11]);
            else if (packet[9] == 24)
            {
                var text = Encoding.UTF8.GetString(packet[10..]).TrimEnd('\0');
                text = new string(text.Where(c => c is >= ' ' and <= '~').Take(100).ToArray());
                if (text.Length > 0) state["version"] = text;
            }
        }
        return state;
    }
}
