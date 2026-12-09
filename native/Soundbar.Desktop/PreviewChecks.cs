using Soundbar.Native;
using System.Reflection;
using System.Text.Json.Nodes;
using System.Windows.Automation.Peers;
using System.Windows.Automation.Provider;

namespace Soundbar.Desktop;

// Exercised only by --verify. No real soundbar is instantiated in this mode.
internal static class PreviewChecks
{
    public static async Task<object> Run(MainWindow window, ControllerModel model)
    {
        if (!model.Demo)
            throw new InvalidOperationException("Preview checks require demo mode.");
        var passed = new List<string>();
        void Check(bool condition, string name)
        {
            if (!condition)
                throw new InvalidOperationException(name);
            passed.Add(name);
        }
        await Idle(window);
        var selectedSource = Descendants(window).OfType<ReportedButton>().First(x => AutomationProperties.GetName(x) == "AUX input");
        Check(UIElementAutomationPeer.CreatePeerForElement(selectedSource)?.GetPattern(PatternInterface.Toggle) is IToggleProvider sourceToggle && sourceToggle.ToggleState == ToggleState.On, "Source selection accessibility follows reports");
        var accessibleVolume = Descendants(window).OfType<AudioSlider>().First();
        ((IRangeValueProvider)UIElementAutomationPeer.CreatePeerForElement(accessibleVolume)!.GetPattern(PatternInterface.RangeValue)!).SetValue(26);
        Check(model.Value("volume") == 26, "Accessible slider actually changes the simulated device");
        await model.Set("volume", 24);
        Click(window, "Connection options");
        await Idle(window);
        Check(window.CurrentPopover?.IsOpen == true && window.CurrentPopover.Child is FrameworkElement connection && connection.Width == 200, "Connection recovery popover opens in one click");
        window.CurrentPopover!.IsOpen = false;
        Click(window, "Appearance");
        await Idle(window);
        Check(window.CurrentPopover?.IsOpen == true && window.CurrentPopover.Child is FrameworkElement appearance && appearance.Width == 196, "Appearance popover matches reference width");
        var light = Descendants(window.CurrentPopover!.Child).OfType<Button>().Single(x => AutomationProperties.GetName(x) == "Light");
        light.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
        await Idle(window);
        Check(Theme.Mode == "Light" && !window.CurrentPopover!.IsOpen, "Theme choice closes popover and preserves controls");
        var assembly = Assembly.GetExecutingAssembly();
        using var stream = assembly.GetManifestResourceStream(assembly.GetManifestResourceNames().Single(x => x.EndsWith("protocol-fixtures.json")))!;
        using var fixtures = JsonDocument.Parse(stream);
        int count = 0;
        foreach (var fixture in fixtures.RootElement.EnumerateArray())
        {
            var packet = fixture.GetProperty("packet").EnumerateArray().Select(x => x.GetByte()).ToArray();
            bool allowed = true;
            try
            {
                S55HProtocol.ValidateCommand(packet);
            }
            catch (ArgumentException) { allowed = false; }
            Check(allowed == fixture.GetProperty("allowedCommand").GetBoolean() && JsonNode.DeepEquals(JsonSerializer.SerializeToNode(S55HProtocol.Decode(packet)), JsonNode.Parse(fixture.GetProperty("expectedState").GetRawText())), "Protocol: " + fixture.GetProperty("name").GetString());
            count++;
        }
        await model.Set("source", 5);
        Check(model.SourceName == "Bluetooth", "Reported source label");
        await model.Set("eq", 3);
        Check(model.ModeName == "Movie", "Reported mode label");
        await model.Set("volume", 100);
        await model.Control(11);
        Check(model.Value("volume") == 100, "Volume upper bound");
        await model.Set("volume", 0);
        await model.Control(12);
        Check(model.Value("volume") == 0, "Volume lower bound");
        Check(model.ProfileAvailable(1) && !model.ProfileAvailable(2) && model.ProfileAvailable(3), "Configured profile availability");
        await model.Set("volume", 24);
        foreach (var view in new[] { "Controls", "Remote" })
        {
            Click(window, view + " view");
            await Idle(window);
            foreach (var theme in new[] { "Dark", "Light", "System" })
            {
                window.ChangeTheme(theme);
                await Idle(window);
                Check(Theme.Mode == theme, view + " theme: " + theme);
                foreach (var slider in Descendants(window).OfType<Slider>())
                    Check(UIElementAutomationPeer.CreatePeerForElement(slider)?.GetPattern(PatternInterface.RangeValue) is IRangeValueProvider, "Native slider accessibility: " + AutomationProperties.GetName(slider));
            }
        }
        var dts = Descendants(window).OfType<ReportSwitch>().First();
        Check(UIElementAutomationPeer.CreatePeerForElement(dts)?.GetPattern(PatternInterface.Toggle) is IToggleProvider, "Native toggle accessibility");
        var previous = model.Value("dts");
        dts.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
        await Idle(window);
        Check(model.Value("dts") != previous, "Switch uses the reported model");
        await Modal(window, "AI Sonic profiles", dialog =>
        {
            var unavailable = Descendants(dialog).OfType<Button>().Single(x => AutomationProperties.GetName(x) == "Sonic 2");
            Check(!unavailable.IsEnabled, "Empty profile disabled");
            Click(dialog, "Sonic 1");
            Check(model.Value("profile") == 1, "Configured profile selects");
        });
        Click(window, "Controls view");
        await Idle(window);
        await model.Set("bass", 4);
        await model.Set("treble", -3);
        await Modal(window, "Sound settings", dialog =>
        {
            Click(dialog, "Reset bass to 0");
            Click(dialog, "Reset treble to 0");
            Check(model.Value("bass") == 0 && model.Value("treble") == 0, "Independent tone reset buttons");
            Check(Descendants(dialog).OfType<ReportSwitch>().Count() == 4, "All four effects available");
        });
        await Modal(window, "Connection help", dialog => Check(dialog.Owner == window, "Native modal ownership"));
        await Modal(window, "Device & connection details", dialog => Check(Descendants(dialog).OfType<CheckBox>().Count() == 2, "Reconnect and media settings; window options remain in tray"));
        await Modal(window, "Select soundbar", dialog => Check(Descendants(dialog).OfType<Button>().Any(x => AutomationProperties.GetName(x) == "Demo soundbar"), "Native device selection recovery"));
        window.Close();
        Check(!window.IsVisible, "X hides instead of closing");
        WindowHost.Show(window);
        await Idle(window);
        Check(window.IsVisible, "Hidden window reopens");
        WindowHost.Toggle(window, true);
        Check(!window.IsVisible, "Tray foreground branch hides with one click");
        WindowHost.Toggle(window);
        await Idle(window);
        Check(window.IsVisible, "One tray click opens hidden window");
        window.WindowState = WindowState.Minimized;
        await Idle(window);
        Check(!window.IsVisible, "Minimize hides to tray");
        WindowHost.Show(window);
        var wasCompact = window.Compact;
        window.ToggleCompact();
        await Idle(window);
        Check(window.Compact != wasCompact, "Expand changes density");
        window.ToggleCompact();
        await Idle(window);
        Check(window.Compact == wasCompact, "Compact restores and docks");
        var geometry = new List<object>();
        foreach (var view in new[] { "Controls", "Remote" })
        {
            foreach (var theme in new[] { "Dark", "Light" })
            {
                foreach (var size in new[] { (398d, 629d), (380d, 640d), (1100d, 720d) })
                {
                    Theme.Apply(theme);
                    var layout = new MainWindow(model, new PreviewSettings { View = view, Theme = theme, Compact = size.Item1 < 740, Persist = false }, true) { WindowStyle = WindowStyle.None, ResizeMode = ResizeMode.NoResize, Width = size.Item1, Height = size.Item2, ShowInTaskbar = false, ShowActivated = false, Left = -20000, Top = -20000 };
                    layout.Show();
                    await Idle(layout);
                    var overflow = Descendants(layout).OfType<ScrollViewer>().Where(x => x.IsVisible).Select(x => x.ScrollableHeight).DefaultIfEmpty(0).Max();
                    Check(overflow < 1, $"No scroll: {view}/{theme}/{size.Item1}x{size.Item2} (overflow {overflow:0.0}; actual {layout.ActualWidth:0.0}x{layout.ActualHeight:0.0})");
                    geometry.Add(new
                    {
                        view,
                        theme,
                        width = size.Item1,
                        height = size.Item2,
                        overflow
                    });
                    layout.Close();
                }
            }
        }
        model.DemoDisconnect();
        await Idle(window);
        Check(!model.CanControl && model.Value("volume") == null && model.SourceName == "Not connected", "Disconnect clears reported values");
        return new
        {
            ok = true,
            checks = passed.Count,
            protocolVectors = count,
            hardwareAccessed = false,
            passed,
            geometry
        };
    }
    static async Task Modal(Window owner, string button, Action<Window> inspect)
    {
        Exception? failure = null;
        var timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(250) };
        timer.Tick += (_, _) =>
        {
            timer.Stop();
            var dialog = owner.OwnedWindows.Cast<Window>().FirstOrDefault(x => x.IsVisible);
            try
            {
                if (dialog == null)
                    throw new InvalidOperationException("Dialog did not open: " + button);
                inspect(dialog);
            }
            catch (Exception e) { failure = e; }
            finally { dialog?.Close(); }
        };
        timer.Start();
        if (button == "Select soundbar" && owner is MainWindow main)
            main.SelectSoundbar();
        else
            Click(owner, button);
        await Idle(owner);
        if (failure != null)
            throw failure;
    }
    static void Click(Window root, string name)
    {
        var b = Descendants(root).OfType<Button>().FirstOrDefault(x => AutomationProperties.GetName(x) == name) ?? throw new InvalidOperationException("Missing button: " + name);
        b.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
    }
    static async Task Idle(Window window)
    {
        await window.Dispatcher.InvokeAsync(() => window.UpdateLayout(), DispatcherPriority.ApplicationIdle);
        await Task.Delay(35);
        await window.Dispatcher.InvokeAsync(() => window.UpdateLayout(), DispatcherPriority.ApplicationIdle);
    }
    internal static IEnumerable<DependencyObject> Descendants(DependencyObject root)
    {
        yield return root;
        for (int i = 0; i < VisualTreeHelper.GetChildrenCount(root); i++)
        foreach (var child in Descendants(VisualTreeHelper.GetChild(root, i)))
            yield return child;
    }
}
