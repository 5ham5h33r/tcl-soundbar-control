using Microsoft.Win32;

namespace Soundbar.Desktop;

internal sealed partial class MainWindow
{
    internal void OpenPreviewDialog(string name)
    {
        switch (name)
        {
            case "sound":
                SoundSettings();
                break;
            case "profiles":
                Profiles();
                break;
            case "details":
                SettingsDialog();
                break;
            case "help":
                Help();
                break;
            case "inputs":
                Dialog("Choose input", SourceChoices(true));
                break;
            default:
                throw new ArgumentException("Unknown preview dialog.");
        }
    }
    void ConfirmAudioPairing()
    {
        var content = UI.Stack(UI.Text("Start Bluetooth audio pairing? This can interrupt the current audio connection.", 14, "Muted"));
        var actions = UI.Row();
        actions.HorizontalAlignment = HorizontalAlignment.Right;
        actions.Margin = new Thickness(0, 16, 0, 0);
        actions.Children.Add(UI.Button("Cancel", null, () => activeDialog?.Close()));
        actions.Children.Add(UI.Button("Start audio pairing", "bluetooth", async () => { activeDialog?.Close(); await model.Control(16); }));
        content.Children.Add(actions);
        Dialog("Start audio pairing", content, 420);
    }
    void Dialog(string title, UIElement content, double width = 580)
    {
        var previousDialog = activeDialog;
        var priorFocus = Keyboard.FocusedElement as DependencyObject;
        var priorName = priorFocus == null ? null : AutomationProperties.GetName(priorFocus);
        double clientWidth = shell.ActualWidth + shell.Margin.Left + shell.Margin.Right, clientHeight = shell.ActualHeight + shell.Margin.Top + shell.Margin.Bottom;
        var dialog = new Window { Owner = previousDialog ?? this, Title = title, Width = Math.Min(width, clientWidth - 38), SizeToContent = SizeToContent.Height, MaxHeight = clientHeight - 32, WindowStyle = WindowStyle.None, AllowsTransparency = true, Background = Brushes.Transparent, ResizeMode = ResizeMode.NoResize, WindowStartupLocation = WindowStartupLocation.CenterOwner, ShowInTaskbar = false, FontFamily = FontFamily, FontSize = 14, UseLayoutRounding = true };
        dialog.SetResourceReference(ForegroundProperty, "Text");
        var stack = UI.Stack();
        var header = UI.Columns(1, -1);
        header.Height = 44;
        header.Margin = new Thickness(0, 0, 0, 10);
        var titleText = UI.Text(title, 16, "Text", FontWeights.SemiBold);
        titleText.LineHeight = 24;
        titleText.In(header, 0);
        UI.Button("Close " + title.ToLowerInvariant(), "close", dialog.Close, true).In(header, 1);
        stack.Children.Add(header);
        stack.Children.Add(content);
        bool reserveFeedback = title is "Sound settings" or "AI Sonic profiles" or "Choose input";
        var localError = UI.Text(model.Error, 13, "Error");
        localError.MinHeight = reserveFeedback ? 20 : 0;
        localError.Margin = new Thickness(0, 12, 0, 0);
        stack.Children.Add(localError);
        refreshers.Add(() => { localError.Text = model.Error; localError.Visibility = string.IsNullOrEmpty(model.Error) && !reserveFeedback ? Visibility.Collapsed : Visibility.Visible; });
        var scroll = new ScrollViewer { Content = stack, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled, MaxHeight = Math.Max(100, clientHeight - 82) };
        var surface = UI.Surface(scroll, 14, "Surface", new Thickness(24));
        surface.BorderThickness = new Thickness(1);
        surface.SetResourceReference(Border.BorderBrushProperty, "Border");
        dialog.Content = surface;
        var scrim = new Border { Background = new SolidColorBrush(Color.FromArgb(204, 16, 19, 26)), Margin = new Thickness(-shell.Margin.Left, -shell.Margin.Top, -shell.Margin.Right, -shell.Margin.Bottom) };
        Grid.SetRowSpan(scrim, 4);
        Panel.SetZIndex(scrim, 1000);
        shell.Children.Add(scrim);
        UIElement? previousContent = null;
        Grid? dimmed = null;
        if (previousDialog?.Content is UIElement previous)
        {
            previousContent = previous;
            previousDialog.Content = null;
            dimmed = new Grid();
            dimmed.Children.Add(previous);
            dimmed.Children.Add(new Border { Background = new SolidColorBrush(Color.FromArgb(204, 16, 19, 26)) });
            previousDialog.Content = dimmed;
        }
        dialog.PreviewKeyDown += (_, e) => { if (e.Key == Key.Escape) { dialog.Close(); e.Handled = true; } };
        dialog.ContentRendered += (_, _) =>
        {
            var center = shell.PointToScreen(new Point(-shell.Margin.Left + clientWidth / 2, -shell.Margin.Top + clientHeight / 2));
            var transform = PresentationSource.FromVisual(dialog)?.CompositionTarget?.TransformFromDevice ?? Matrix.Identity;
            var point = transform.Transform(center);
            dialog.Left = point.X - dialog.ActualWidth / 2;
            dialog.Top = point.Y - dialog.ActualHeight / 2;
        };
        activeDialog = dialog;
        Update();
        dialog.Closed += (_, _) =>
        {
            activeDialog = previousDialog;
            shell.Children.Remove(scrim);
            if (previousDialog != null)
            {
                if (previousContent != null)
                {
                    dimmed?.Children.Remove(previousContent);
                    previousDialog.Content = previousContent;
                }
                previousDialog.Activate();
            }
            else
            {
                Build();
                Activate();
            }
            Dispatcher.BeginInvoke(() => { if (priorName != null) PreviewChecks.Descendants(previousDialog ?? this).OfType<Control>().FirstOrDefault(x => AutomationProperties.GetName(x) == priorName)?.Focus(); }, DispatcherPriority.Loaded);
        };
        dialog.ShowDialog();
    }
    void SoundSettings() => Dialog("Sound settings", SoundOptions(true));
    void Profiles()
    {
        var stack = UI.Stack(UI.Text("Choose a calibration saved on your soundbar.", 14, "Muted"));
        var grid = UI.Columns(1, 0, 1);
        grid.ColumnDefinitions[1].Width = new GridLength(12);
        grid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(76) });
        grid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(12) });
        grid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(76) });
        grid.Margin = new Thickness(0, 20, 0, 20);
        for (int i = 0; i < 4; i++)
        {
            var id = i;
            var available = model.ProfileAvailable(id);
            var caption = id == 0 ? "Default" : "Sonic " + id;
            var subtitle = id == 0 ? "Uncalibrated" : model.ProfileStatus(id) switch
            {
                true => "Saved profile",
                false => "Not configured",
                _ => model.Connected ? "Waiting for device" : "Connect to check"
            };
            var button = ChoiceButton(caption, null, async () => await model.Set("profile", id));
            button.Padding = new Thickness(12);
            button.HorizontalContentAlignment = HorizontalAlignment.Left;
            button.SetResourceReference(Button.BorderBrushProperty, "Muted");
            var heading = UI.Row(new Glyph(id == 0 ? "profile-default" : "profile", 22) { Margin = new Thickness(0, 0, 8, 0) }, UI.Text(caption, 15));
            var secondary = UI.Text(subtitle, 13, "Muted");
            secondary.Margin = new Thickness(0, 8, 0, 0);
            button.Content = UI.Stack(heading, secondary);
            selections.Add((button, "profile", id));
            refreshers.Add(() => button.IsEnabled = model.CanControl && model.ProfileAvailable(id));
            button.In(grid, i % 2 * 2, i / 2 * 2);
        }
        stack.Children.Add(grid);
        stack.Children.Add(UI.Text("Set up empty profiles in TCL Home.", 13, "Muted"));
        Dialog("AI Sonic profiles", stack);
    }
    internal async void SelectSoundbar()
    {
        var stack = UI.Stack();
        var status = UI.Text("Looking for nearby S55H control devices...", 13, "Muted");
        status.Margin = new Thickness(0, 5, 0, 12);
        stack.Children.Add(status);
        var choices = UI.Stack();
        stack.Children.Add(choices);
        Button? scan = null;
        async Task Search()
        {
            if (scan == null)
                return;
            scan.IsEnabled = false;
            choices.Children.Clear();
            status.Text = "Looking for nearby S55H control devices...";
            try
            {
                var devices = await model.Scan();
                if (activeDialog == null)
                    return;
                status.Text = devices.Length == 0 ? "No S55H found. Keep it powered on and close TCL Home's control connection. Audio pairing is separate from these controls." : "Choose the soundbar you want to control.";
                foreach (var device in devices)
                {
                    var id = device.GetProperty("id").GetString()!;
                    var label = device.GetProperty("name").GetString()!;
                    var nearby = device.GetProperty("nearby").GetBoolean();
                    var button = UI.Button(label, "bluetooth", async () => { activeDialog?.Close(); await model.Connect(id); });
                    button.HorizontalContentAlignment = HorizontalAlignment.Left;
                    button.Content = UI.Row(new Glyph("bluetooth"), UI.Stack(UI.Text("  " + label, 13), UI.Text(nearby ? "  Nearby" : "  Saved device / not seen in this scan", 12, "Muted")));
                    button.MinHeight = 58;
                    choices.Children.Add(button);
                }
            }
            catch (Exception e) { status.Text = e.Message; }
            finally { scan.IsEnabled = true; }
        }
        scan = UI.Button("Scan again", "scan", async () => await Search());
        stack.Children.Add(scan);
        stack.Loaded += async (_, _) => await Search();
        Dialog("Select soundbar", stack, 440);
        await Task.CompletedTask;
    }
    void Help()
    {
        var stack = UI.Stack();
        foreach (var paragraph in new[] { "Try demo lets you explore the controls without a soundbar. All demo changes are simulated and never sent over Bluetooth.", "Turn on Windows Bluetooth and your soundbar, then click Connect. The Windows app remembers your selected control device. Automatic reconnection is optional in device details. If a connection is stuck, use the arrow beside Connect and select Select soundbar. Device & connection details also keeps Choose soundbar available. Expanded view also shows Choose soundbar next to Connect.", "To keep your connection, click the soundbar's wave icon in the Windows notification area to hide or show the controls. The window's X also hides the controls and keeps the Bluetooth connection alive. Right-click the tray icon and choose Exit to close the app and disconnect.", "If another controller is using the soundbar, disconnect it before trying again. TCL Home may keep a background control connection after its screen closes. Audio pairing can stay connected.", "Bluetooth control is separate from audio pairing. You can control the soundbar while using HDMI, Optical, or AUX.", "No Wi-Fi or internet connection is needed. Leave the soundbar on its current input; Bluetooth audio pairing is separate from control." })
        {
            var text = UI.Text(paragraph, 14, "Muted");
            text.LineHeight = 21;
            text.Margin = new Thickness(0, 0, 0, 12);
            stack.Children.Add(text);
        }
        Dialog("Connection help", stack);
    }
    void SoundHelp()
    {
        var stack = UI.Stack();
        foreach (var (label, description) in new[] { ("Night mode", "The soundbar's night listening option."), ("Surround Enhance", "Spatial sound processing."), ("Dialogue Enhance", "Speech-focused processing."), ("DTS Virtual:X", "Virtual surround processing."), ("AI Sonic profiles", "Saved room calibrations. Create a new calibration in TCL Home.") })
        {
            stack.Children.Add(UI.Text(label, 15, "Text", FontWeights.SemiBold));
            var text = UI.Text(description, 15, "Muted");
            text.LineHeight = 22.5;
            text.Margin = new Thickness(0, 0, 0, 12);
            stack.Children.Add(text);
        }
        Dialog("Sound options", stack);
    }
    void SettingsDialog()
    {
        var stack = UI.Stack();
        TextBlock SectionTitle(string title)
        {
            var text = UI.Text(title, 13, "Text", FontWeights.SemiBold);
            text.LineHeight = 19.5;
            return text;
        }
        void Paragraph(string value, bool small = false)
        {
            var text = UI.Text(value, small ? 11 : 14, "Muted");
            text.LineHeight = small ? 16.5 : 21;
            text.Margin = new Thickness(0, 6, 0, 10);
            stack.Children.Add(text);
        }
        void Divider(bool compact = false)
        {
            var line = new Border { Height = 1, Margin = new Thickness(0, compact ? 16 : 18, 0, 16) };
            line.SetResourceReference(Border.BackgroundProperty, "Border");
            stack.Children.Add(line);
        }
        if (narrow)
        {
            stack.Children.Add(SectionTitle("Connection"));
            Paragraph("Choose your soundbar again if a connection is stuck, or select a different one.");
            var choose = UI.Button("Choose soundbar", "bluetooth", () => { activeDialog?.Close(); SelectSoundbar(); });
            choose.HorizontalAlignment = HorizontalAlignment.Left;
            choose.Padding = new Thickness(12, 8, 12, 8);
            choose.SetResourceReference(Button.BorderBrushProperty, "Border");
            choose.Content = UI.Row(new Glyph("bluetooth", 18) { Margin = new Thickness(0, 0, 8, 0) }, UI.Text("Choose soundbar", 14));
            stack.Children.Add(choose);
            Divider(true);
        }
        stack.Children.Add(SectionTitle("Your soundbar"));
        Paragraph(model.DeviceName ?? "No soundbar saved yet");
        var auto = new CheckBox { Content = "Reconnect automatically", IsChecked = model.AutoReconnect, MinHeight = 44, FontSize = 14, IsEnabled = !model.Observe };
        auto.SetResourceReference(Control.ForegroundProperty, "Text");
        auto.Click += async (_, _) => { try { await model.Preferences(auto.IsChecked == true); } catch (Exception e) { model.SetError(e.Message); } };
        stack.Children.Add(auto);
        Paragraph("Optional: try your saved soundbar when the app opens or Bluetooth returns. If Windows keeps retrying, use Choose soundbar to select it again.", true);
        var forgetRow = new WrapPanel();
        var forget = UI.Button("Forget soundbar", "forget", async () => { try { await model.Forget(); activeDialog?.Close(); } catch (Exception e) { model.SetError(e.Message); } });
        forget.Padding = new Thickness(12, 8, 12, 8);
        forget.Content = UI.Row(new Glyph("forget", 18) { Margin = new Thickness(0, 0, 8, 0) }, UI.Text("Forget soundbar", 16));
        forgetRow.Children.Add(forget);
        var notices = new TextBlock { FontSize = 16, VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(4, 0, 0, 0) };
        var link = new System.Windows.Documents.Hyperlink(new System.Windows.Documents.Run("Third-party notices"));
        link.SetResourceReference(System.Windows.Documents.TextElement.ForegroundProperty, "Accent");
        link.Click += (_, _) => { var path = Path.Combine(AppContext.BaseDirectory, "THIRD-PARTY-NOTICES.txt"); Dialog("Third-party notices", UI.Text(File.Exists(path) ? File.ReadAllText(path) : "Lucide icons, ISC/MIT. See the included THIRD-PARTY-NOTICES.txt.", 12, "Muted")); };
        notices.Inlines.Add(link);
        forgetRow.Children.Add(notices);
        stack.Children.Add(forgetRow);
        Divider();
        stack.Children.Add(SectionTitle("On this PC"));
        var nowPlaying = new CheckBox { Content = "Show Now Playing", IsChecked = settings.ShowNowPlaying, MinHeight = 44, FontSize = 14 };
        nowPlaying.SetResourceReference(Control.ForegroundProperty, "Text");
        nowPlaying.Click += (_, _) => { settings.ShowNowPlaying = nowPlaying.IsChecked == true; settings.Save(); RenderMedia(); };
        stack.Children.Add(nowPlaying);
        Paragraph("Show the current Windows media player below volume in Controls. Playback buttons control that player. Track details and artwork stay on this laptop.", true);
        Divider();
        foreach (var (label, value) in new[] { ("Model", "TCL S55H"), ("Firmware", model.State.TryGetValue("version", out var version) ? version.GetString() ?? "--" : "--"), ("Last device report", model.Snapshot.ValueKind == JsonValueKind.Object && model.Snapshot.TryGetProperty("lastReport", out var report) ? report.GetString() ?? "No report yet" : "No report yet") })
        {
            var row = UI.Columns(-1, 1);
            var name = UI.Text(label, 14, "Muted");
            name.Width = 130;
            name.Margin = new Thickness(0, 5, 10, 5);
            name.In(row, 0);
            UI.Text(value, 14).In(row, 1);
            stack.Children.Add(row);
        }
        var actions = new WrapPanel { Margin = new Thickness(0, 16, 0, 0) };
        actions.Children.Add(UI.Button("Refresh device state", null, async () => await model.Query()));
        actions.Children.Add(UI.Button("Export connection log", null, () =>
        {
            var picker = new SaveFileDialog { FileName = "soundbar-wpf-connection-log.json", Filter = "JSON files|*.json", DefaultExt = ".json" };
            if (picker.ShowDialog(activeDialog) == true)
                try
                {
                    File.WriteAllText(picker.FileName, model.Snapshot.ValueKind == JsonValueKind.Undefined ? "{}" : JsonSerializer.Serialize(model.Snapshot, new JsonSerializerOptions { WriteIndented = true }));
                }
                catch (Exception e) { model.SetError(e.Message); }
        }));
        var pairing = DeviceButton("Start audio pairing", "bluetooth", ConfirmAudioPairing);
        actions.Children.Add(pairing);
        stack.Children.Add(actions);
        var log = new TextBox { Text = model.Snapshot.ValueKind == JsonValueKind.Object && model.Snapshot.TryGetProperty("logs", out var logs) ? string.Join("\n", logs.EnumerateArray().Select(x => x.GetProperty("time").GetString() + "  " + x.GetProperty("message").GetString())) : "No activity yet.", IsReadOnly = true, TextWrapping = TextWrapping.Wrap, FontFamily = new FontFamily("Consolas"), FontSize = 12, MinHeight = 80, MaxHeight = 170, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, Margin = new Thickness(0, 12, 0, 12), Padding = new Thickness(10), BorderThickness = new Thickness(1) };
        log.SetResourceReference(Control.BackgroundProperty, "Inset");
        log.SetResourceReference(Control.ForegroundProperty, "Muted");
        log.SetResourceReference(Control.BorderBrushProperty, "Border");
        UI.Name(log, "Connection log");
        stack.Children.Add(log);
        var feature = new Expander { Header = "Feature coverage", FontSize = 14 };
        feature.SetResourceReference(Control.ForegroundProperty, "Text");
        feature.Content = UI.Text("Source, volume, presets, tone, effects, and saved profile selection have been verified on an S55H. Power and track commands are implemented but have not been physically tested.\n\nNew room calibration, firmware updates, and TCL account features still require TCL Home. LED brightness has no verified Bluetooth command here, so its remote key is disabled.\n\nSelected values follow soundbar reports. Connection logs stay in memory until you exit the app or export them.", 14, "Muted");
        stack.Children.Add(feature);
        Dialog("Device & connection details", stack);
    }
}
