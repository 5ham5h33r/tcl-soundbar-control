using Soundbar.Native;
using System.Reflection;
using System.Text.Json.Nodes;
using System.Windows.Automation.Peers;
using System.Windows.Automation.Provider;

namespace Soundbar.Desktop;

// Exercised only by --verify. No real soundbar is instantiated in this mode.
internal static class NativeChecks
{
    public static async Task<object> Run(MainWindow window, ControllerModel model)
    {
        if (!model.Demo)
            throw new InvalidOperationException("Native checks require demo mode.");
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
        var inputMarker = Descendants(window).OfType<Border>().Single(x => AutomationProperties.GetAutomationId(x) == "input-selection-marker");
        var movement = (TranslateTransform)inputMarker.RenderTransform;
        double before = movement.X;
        await model.Set("source", 5);
        await Idle(window);
        Check(!SystemParameters.ClientAreaAnimation || movement.HasAnimatedProperties, "Reported input changes animate the shared underline");
        await Task.Delay(230);
        var bluetoothInput = Descendants(window).OfType<Button>().Single(x => AutomationProperties.GetName(x) == "Bluetooth input");
        var markerParent = (Visual)VisualTreeHelper.GetParent(inputMarker);
        var targetPoint = bluetoothInput.TranslatePoint(new Point((bluetoothInput.ActualWidth - 44) / 2, bluetoothInput.ActualHeight - 2), (UIElement)markerParent);
        Check(Math.Abs(movement.X - targetPoint.X) < .1 && movement.X > before && Math.Abs(inputMarker.ActualWidth - 44) < .1, "Input underline settles under the reported selection");
        await model.Set("source", 1);
        await model.Set("source", 4);
        await model.Set("source", 2);
        await Idle(window);
        await Task.Delay(230);
        Check(Descendants(window).OfType<ReportedButton>().Single(x => x.Pressed && AutomationProperties.GetName(x).EndsWith(" input")).GetValue(AutomationProperties.NameProperty).Equals("Optical input"), "Rapid input changes finish on the last reported selection");
        await model.Set("source", 4);
        Check(MediaAppLauncher.MatchesDesktopProcess("Spotify.exe", "Spotify") && !MediaAppLauncher.MatchesDesktopProcess("Spotify.exe", "chrome"), "Desktop media activation matches the reported executable");
        Check(MediaAppLauncher.MatchesDesktopProcess("Chrome.Profile1", "chrome") && !MediaAppLauncher.MatchesDesktopProcess("Chrome.Profile1", "msedge"), "Browser media activation respects its player");
        Check(!MediaAppLauncher.MatchesDesktopProcess("SpotifyAB.SpotifyMusic_hash!Spotify", "Spotify"), "Store media activation requires the full package identity");
        bool staleMediaRejected = false;
        try
        {
            await new MediaService().OpenApp("stale-session");
        }
        catch (InvalidOperationException) { staleMediaRejected = true; }
        Check(staleMediaRejected, "Stale media cannot open an unrelated app");
        var startupOff = WindowHost.PlanStartupMigration(null, null, @"C:\Apps\TCL-Soundbar-Control.exe");
        Check(startupOff.command == null && !startupOff.removePreview, "Startup migration stays opt-in");
        var startupPreview = WindowHost.PlanStartupMigration(null, "\"C:\\Preview\\TCL-Soundbar-WPF-Preview.exe\" --start-hidden", @"C:\Apps\TCL-Soundbar-Control.exe");
        Check(startupPreview.command == "\"C:\\Apps\\TCL-Soundbar-Control.exe\" --start-hidden" && startupPreview.removePreview, "Preview startup moves to stable without duplicate registration");
        var startupLegacy = WindowHost.PlanStartupMigration("\"C:\\Legacy\\tcl-soundbar-control.exe\"", null, @"C:\Apps\TCL-Soundbar-Control.exe");
        Check(startupLegacy.command == "\"C:\\Apps\\TCL-Soundbar-Control.exe\" --start-hidden", "Legacy startup preserves its opt-in at the new executable");
        var startupCustom = WindowHost.PlanStartupMigration("\"C:\\Custom\\MyController.exe\"", null, @"C:\Apps\TCL-Soundbar-Control.exe");
        Check(startupCustom.command == null && !startupCustom.removePreview, "Startup migration leaves unrelated custom commands alone");
        var savedChoice = new SavedDevice(1, "tcl_demoS55H_selected", "random");
        var refreshedChoice = savedChoice with
        {
            Address = 2,
            WindowsId = "demo-endpoint"
        };
        Check(NativeDeviceDiscovery.MatchSaved([new(savedChoice, true, true)], savedChoice) == savedChoice, "Discovery retains an observed saved address");
        Check(NativeDeviceDiscovery.MatchSaved([new(savedChoice, true), new(refreshedChoice, true, true)], savedChoice) == refreshedChoice, "Fresh exact identity takes precedence over a stale cached address");
        Check(NativeDeviceDiscovery.MatchSaved([new(refreshedChoice, true, true), new(refreshedChoice with { Address = 3 }, true, true)], savedChoice) == null, "Duplicate advertised identities cannot silently replace the saved soundbar");
        Check(NativeDeviceDiscovery.MatchSaved([new(new SavedDevice(4, "tcl_demoS55H_other", "public"), true, true)], savedChoice) == null, "Discovery never substitutes another S55H");
        Check(JsonSerializer.Deserialize<SavedDevice>("{\"Address\":1,\"Name\":\"tcl_demoS55H_selected\",\"AddressType\":\"random\"}")?.WindowsId == null, "Existing saved-device files migrate without losing their choice");
        Check(NativeDeviceDiscovery.TryAddress("00:00:00:00:00:01", out var parsedAddress) && parsedAddress == 1 && !NativeDeviceDiscovery.TryAddress("not-an-address", out _), "Endpoint addresses require a valid hexadecimal address");
        int opens = 0, discoveries = 0;
        var recovered = await NativeDeviceDiscovery.Resolve<string>(savedChoice,
            (choice, _) => Task.FromResult(++opens == 1 ? null : choice.WindowsId),
            (_, _) => { discoveries++; return Task.FromResult(new[] { new DiscoveredSoundbar(refreshedChoice, true, true) }); }, CancellationToken.None);
        Check(recovered.Device == "demo-endpoint" && opens == 2 && discoveries == 1, "A cold Windows device cache triggers exactly one discovery and reopens the refreshed endpoint");
        opens = discoveries = 0;
        var fast = await NativeDeviceDiscovery.Resolve<string>(savedChoice,
            (_, _) => { opens++; return Task.FromResult<string?>("already-available"); },
            (_, _) => { discoveries++; return Task.FromResult(Array.Empty<DiscoveredSoundbar>()); }, CancellationToken.None);
        Check(fast.Device == "already-available" && opens == 1 && discoveries == 0, "A working saved connection never runs unnecessary discovery");
        opens = discoveries = 0;
        var absent = await NativeDeviceDiscovery.Resolve<string>(savedChoice,
            (_, _) => { opens++; return Task.FromResult<string?>(null); },
            (_, _) => { discoveries++; return Task.FromResult(Array.Empty<DiscoveredSoundbar>()); }, CancellationToken.None);
        Check(absent.Device == null && opens == 2 && discoveries == 1, "An absent device ends its bounded discovery without an endless retry");
        bool cancelledRecovery = false;
        using (var cancellation = new CancellationTokenSource())
        {
            try
            {
                await NativeDeviceDiscovery.Resolve<string>(savedChoice, (_, _) => Task.FromResult<string?>(null),
                    (_, _) => { cancellation.Cancel(); return Task.FromResult(new[] { new DiscoveredSoundbar(refreshedChoice, true, true) }); }, cancellation.Token);
            }
            catch (OperationCanceledException) { cancelledRecovery = true; }
        }
        Check(cancelledRecovery, "Cancelling discovery cannot open a late replacement connection");
        Check(MainWindow.DiscoveryStatus([JsonSerializer.SerializeToElement(new { nearby = false })]).StartsWith("No nearby"), "A saved-only selector result is not described as a fresh discovery");
        Check(MainWindow.DiscoveryStatus([]).StartsWith("No S55H"), "An empty scan has its own recovery message");
        Check(MainWindow.DiscoveryStatus([JsonSerializer.SerializeToElement(new { nearby = false, connected = true, saved = true })]).StartsWith("Your soundbar is connected"), "An already connected soundbar is not reported as an unavailable saved device");
        var accessibleVolume = Descendants(window).OfType<AudioSlider>().First();
        ((IRangeValueProvider)UIElementAutomationPeer.CreatePeerForElement(accessibleVolume)!.GetPattern(PatternInterface.RangeValue)!).SetValue(26);
        Check(model.Value("volume") == 26, "Accessible slider actually changes the simulated device");
        await model.Set("volume", 24);
        Click(window, "Connection options");
        await Idle(window);
        Check(window.CurrentPopover?.IsOpen == true && window.CurrentPopover.Child is FrameworkElement connection && connection.Width == 200, "Connection recovery popover opens in one click");
        window.CurrentPopover!.IsOpen = false;
        Click(window, "Appearance");
        var focusedAppearance = Descendants(window.CurrentPopover!.Child).OfType<Button>().Single(x => AutomationProperties.GetName(x) == "Dark");
        focusedAppearance.Focus();
        await Idle(window);
        Check(focusedAppearance.IsKeyboardFocused, "Delayed native popover opening preserves chosen keyboard focus");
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
        Check(SwitchReceivesPointer(window, dts), "Remote effect switch receives clicks across its full target");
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
            foreach (var toggle in Descendants(dialog).OfType<ReportSwitch>())
                Check(SwitchReceivesPointer(dialog, toggle), "Effect switch receives pointer input: " + AutomationProperties.GetName(toggle));
        });
        await Modal(window, "Connection help", dialog => Check(dialog.Owner == window, "Native modal ownership"));
        await Modal(window, "Device & connection details", dialog => Check(Descendants(dialog).OfType<CheckBox>().Count() == 2, "Reconnect and media settings; window options remain in tray"));
        const string staleConnectionError = "Old connection failed. Try Select soundbar.";
        model.SetError(staleConnectionError);
        await Modal(window, "Select soundbar", dialog =>
        {
            Check(Descendants(dialog).OfType<Button>().Any(x => AutomationProperties.GetName(x) == "Demo soundbar"), "Native device selection recovery");
            Check(!Descendants(dialog).OfType<TextBlock>().Any(x => x.IsVisible && x.Text.Contains(staleConnectionError)), "The selector never repeats a stale instruction to select the soundbar");
        });
        model.ClearError();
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
                    var layout = new MainWindow(model, new DesktopSettings { View = view, Theme = theme, Compact = size.Item1 < 740, Persist = false }, true) { WindowStyle = WindowStyle.None, ResizeMode = ResizeMode.NoResize, Width = size.Item1, Height = size.Item2, ShowInTaskbar = false, ShowActivated = false, Left = -20000, Top = -20000 };
                    layout.Show();
                    await Idle(layout);
                    if (view == "Controls")
                    {
                        var playerButton = Descendants(layout).OfType<Button>().Single(x => AutomationProperties.GetName(x) == "Open Spotify");
                        Check(playerButton.Focusable && playerButton.ActualHeight == 56 && playerButton.ActualWidth > 250 && UIElementAutomationPeer.CreatePeerForElement(playerButton)?.GetPattern(PatternInterface.Invoke) is IInvokeProvider, $"Entire media block is accessible: {theme}/{size.Item1}");
                    }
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
        // Exercise the actual hover template with a real mouse-over in this isolated demo.
        var oldCursor = System.Windows.Forms.Cursor.Position;
        var oldTopmost = window.Topmost;
        window.Topmost = true;
        try
        {
            WindowHost.Show(window);
            Click(window, "Controls view");
            foreach (var palette in new[] { "Dark", "Light" })
            {
                window.ChangeTheme(palette);
                await Idle(window);
                foreach (var label in new[] { "Connect soundbar", "Connection options" })
                {
                    var button = Descendants(window).OfType<Button>().Single(x => AutomationProperties.GetName(x) == label);
                    var point = button.PointToScreen(new Point(button.ActualWidth / 2, button.ActualHeight / 2));
                    System.Windows.Forms.Cursor.Position = new System.Drawing.Point((int)point.X, (int)point.Y);
                    await Task.Delay(100);
                    Mouse.Synchronize();
                    await Idle(window);
                    var plate = (Border)button.Template.FindName("plate", button);
                    Check(button.IsMouseOver && plate.Background is SolidColorBrush brush && brush.Color == Theme.Brush("AccentHover").Color, palette + " accent hover retains its blue background: " + label + $" (hover={button.IsMouseOver}; background={plate.Background}; expected={Theme.Brush("AccentHover")}; bounds={button.ActualWidth}x{button.ActualHeight}; point={point}; cursor={System.Windows.Forms.Cursor.Position}; nativeVisible={WindowHost.NativeVisible(window)}; over={Mouse.DirectlyOver?.GetType().Name})");
                    Check(label != "Connect soundbar" || button.ToolTip == null, "Labeled Connect has no redundant tooltip: " + palette);
                }
            }
        }
        finally { System.Windows.Forms.Cursor.Position = oldCursor; window.Topmost = oldTopmost; }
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
    static bool SwitchReceivesPointer(Window root, ReportSwitch toggle)
    {
        return new[] { new Point(22, 22), new Point(2, 2), new Point(41, 41) }.All(point =>
        {
            var hit = root.InputHitTest(toggle.TranslatePoint(point, root)) as DependencyObject;
            return hit == toggle || hit is Visual && toggle.IsAncestorOf(hit);
        });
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
