namespace Soundbar.Desktop;

internal sealed partial class MainWindow
{
    bool soundbarSelectorOpen;
    internal static string DiscoveryStatus(JsonElement[] devices)
    {
        bool Flag(JsonElement item, string name) => item.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;
        if (devices.Any(x => Flag(x, "connected")))
            return "Your soundbar is connected. Other available S55H soundbars will appear here.";
        if (devices.Any(x => Flag(x, "nearby")))
            return "Choose the soundbar you want to control.";
        if (devices.Any(x => Flag(x, "saved")))
            return "No nearby S55H control devices found. The saved device below was not detected in this scan.";
        return devices.Length > 0
            ? "No nearby S55H control devices found. Windows knows the devices below, but they were not detected in this scan."
            : "No S55H control devices found. Keep the soundbar awake and close any other controller, then scan again.";
    }

    internal async void SelectSoundbar()
    {
        if (soundbarSelectorOpen)
            return;
        soundbarSelectorOpen = true;
        bool connectingChoice = false;
        int intent = 0;
        Window? picker = null;
        try
        {
            await model.BeginSelection();
            var stack = UI.Stack();
            var status = UI.Text("Looking for nearby S55H control devices...", 13, "Muted");
            status.Margin = new Thickness(0, 5, 0, 12);
            stack.Children.Add(status);
            var choices = UI.Stack();
            stack.Children.Add(choices);
            Button? scan = null;
            bool Current(int request) => request == intent && picker?.IsVisible == true;
            void Message(string message, string color = "Muted")
            {
                status.Text = message;
                status.SetResourceReference(TextBlock.ForegroundProperty, color);
            }
            async Task Search()
            {
                int request = ++intent;
                if (scan == null)
                    return;
                scan.IsEnabled = false;
                Message("Looking for nearby S55H control devices...");
                if (connectingChoice)
                {
                    await model.Disconnect();
                    connectingChoice = false;
                }
                if (!Current(request))
                    return;
                choices.Children.Clear();
                choices.IsEnabled = true;
                try
                {
                    var devices = await model.Scan();
                    if (!Current(request))
                        return;
                    Message(DiscoveryStatus(devices));
                    foreach (var device in devices)
                    {
                        string id = device.GetProperty("id").GetString()!;
                        string label = device.GetProperty("name").GetString()!;
                        bool nearby = device.GetProperty("nearby").GetBoolean();
                        bool remembered = device.TryGetProperty("saved", out var saved) && saved.GetBoolean();
                        var button = UI.Button(label, "bluetooth", async () =>
                        {
                            if (model.Connected && model.SavedId == id)
                            {
                                picker?.Close();
                                return;
                            }
                            int connectRequest = ++intent;
                            connectingChoice = true;
                            choices.IsEnabled = false;
                            Message("Connecting to the soundbar...");
                            try
                            {
                                await model.Connect(id);
                                if (!Current(connectRequest))
                                    return;
                                if (model.Connected)
                                {
                                    connectingChoice = false;
                                    picker?.Close();
                                }
                                else
                                    Message(model.Error, "Error");
                            }
                            finally
                            {
                                if (Current(connectRequest))
                                {
                                    connectingChoice = false;
                                    choices.IsEnabled = true;
                                }
                            }
                        });
                        string detail = model.Connected && model.SavedId == id ? "Connected" : nearby ? "Detected nearby" : remembered ? "Saved / not currently visible" : "Known to Windows / not currently visible";
                        button.HorizontalContentAlignment = HorizontalAlignment.Left;
                        button.Content = UI.Row(new Glyph("bluetooth"), UI.Stack(UI.Text("  " + label, 13), UI.Text("  " + detail, 12, "Muted")));
                        button.MinHeight = 58;
                        choices.Children.Add(button);
                    }
                }
                catch (Exception error) { if (Current(request)) Message(error.Message, "Error"); }
                finally { if (Current(request)) scan.IsEnabled = true; }
            }
            scan = UI.Button("Scan again", "scan", async () => await Search());
            stack.Children.Add(scan);
            stack.Loaded += async (_, _) => { picker = Window.GetWindow(stack); await Search(); };
            Dialog("Select soundbar", stack, 440);
        }
        finally
        {
            ++intent;
            if (connectingChoice)
                await model.Disconnect();
            model.EndSelection();
            soundbarSelectorOpen = false;
        }
    }
}
