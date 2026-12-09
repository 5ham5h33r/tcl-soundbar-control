using System.IO.Pipes;
using System.Reflection;
using System.Windows.Interop;
using System.Windows.Media.Imaging;
using Microsoft.Win32;
using Forms = System.Windows.Forms;

namespace Soundbar.Desktop;

internal sealed class App : Application
{
    public static bool Exiting
    {
        get; private set;
    }
    static MainWindow? window;
    static DesktopSettings settings = null!;
    ControllerModel? model;
    Forms.NotifyIcon? tray;
    Mutex? mutex;
    readonly CancellationTokenSource lifetime = new();
    bool isolated;
    [STAThread]
    public static int Main(string[] args)
    {
        var app = new App { ShutdownMode = ShutdownMode.OnExplicitShutdown };
        Forms.Application.EnableVisualStyles();
        try
        {
            app.Startup += async (_, _) => await app.Start(args);
            app.Run();
            return Environment.ExitCode;
        }
        catch (Exception e)
        {
            Directory.CreateDirectory(DesktopSettings.DirectoryPath);
            File.WriteAllText(Path.Combine(DesktopSettings.DirectoryPath, "desktop-error.log"), e.ToString());
            if (!args.Contains("--capture") && !args.Contains("--verify") && !args.Contains("--smoke"))
                MessageBox.Show(e.Message, "Soundbar Control", MessageBoxButton.OK, MessageBoxImage.Error);
            return 1;
        }
    }
    async Task Start(string[] args)
    {
        string? Option(string name)
        {
            var i = Array.IndexOf(args, name);
            return i >= 0 && i + 1 < args.Length ? args[i + 1] : null;
        }
        var capture = Option("--capture");
        isolated = args.Contains("--demo") || args.Contains("--observe") || args.Contains("--verify") || capture != null;
        if (!isolated)
        {
            mutex = new Mutex(true, "Local\\TCLSoundbar-WpfPreview", out var created);
            if (!created || args.Contains("--exit"))
            {
                try
                {
                    if (created)
                    {
                        Shutdown();
                        return;
                    }
                    using var pipe = new NamedPipeClientStream(".", "TCLSoundbar-WpfPreview", PipeDirection.Out);
                    await pipe.ConnectAsync(1500);
                    pipe.WriteByte(args.Contains("--exit") ? (byte)2 : (byte)1);
                }
                catch (Exception e) when (e is IOException or TimeoutException) { }
                Shutdown();
                return;
            }
            _ = Listen();
        }
        settings = isolated ? new DesktopSettings() : DesktopSettings.Load();
        settings.Persist = !isolated;
        if (Option("--theme") is string theme)
            settings.Theme = theme;
        if (Option("--view") is string view)
            settings.View = view;
        if (args.Contains("--expanded"))
            settings.Compact = false;
        Theme.Apply(settings.Theme);
        var directory = DesktopSettings.DirectoryPath;
        // Only copy the remembered device, never the installed app's auto-connect preference.
        if (!isolated)
        {
            Directory.CreateDirectory(directory);
            var previewChoice = Path.Combine(directory, "native-soundbar.json");
            var stableChoice = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TCLSoundbarControl", "native-soundbar.json");
            if (!File.Exists(previewChoice) && File.Exists(stableChoice))
            {
                try
                {
                    using var choice = JsonDocument.Parse(File.ReadAllText(stableChoice));
                    File.WriteAllText(previewChoice, JsonSerializer.Serialize(new
                    {
                        Saved = choice.RootElement.GetProperty("Saved").Clone(),
                        AutoReconnect = false
                    }));
                }
                catch (Exception e) when (e is IOException or JsonException or KeyNotFoundException) { }
            }
        }
        model = new ControllerModel(args.Contains("--demo") || args.Contains("--verify") || capture != null, args.Contains("--observe"), directory, args.Contains("--smoke"));
        if (Option("--state") == "disconnected")
            model.DemoDisconnect();
        window = new MainWindow(model, settings, capture != null);
        MainWindow = window;
        if (capture != null)
        {
            window.WindowStyle = WindowStyle.None;
            window.ResizeMode = ResizeMode.NoResize;
            window.Width = Option("--width") is string width ? double.Parse(width) : settings.Compact ? 398 : 1100;
            window.Height = Option("--height") is string height ? double.Parse(height) : settings.Compact ? 629 : 720;
            window.ShowInTaskbar = false;
            window.ShowActivated = false;
            window.Left = -20000;
            window.Top = -20000;
            window.Show();
            await Dispatcher.InvokeAsync(() => { }, DispatcherPriority.ApplicationIdle);
            window.UpdateLayout();
            if (Option("--dialog") is string dialogName)
            {
                var timer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(180) };
                timer.Tick += (_, _) => { timer.Stop(); var dialog = window.OwnedWindows.Cast<Window>().Last(x => x.IsVisible); dialog.UpdateLayout(); CaptureComposite(window, dialog, capture); dialog.Close(); };
                timer.Start();
                window.OpenCaptureDialog(dialogName);
                Exiting = true;
                window.Close();
                Shutdown();
                return;
            }
            var image = new RenderTargetBitmap((int)window.ActualWidth, (int)window.ActualHeight, 96, 96, PixelFormats.Pbgra32);
            image.Render(window);
            var encoder = new PngBitmapEncoder();
            encoder.Frames.Add(BitmapFrame.Create(image));
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(capture))!);
            using (var output = File.Create(capture))
                encoder.Save(output);
            File.WriteAllText(Path.ChangeExtension(capture, ".layout.json"), JsonSerializer.Serialize(Inspect(window), new JsonSerializerOptions { WriteIndented = true }));
            Exiting = true;
            window.Close();
            Shutdown();
            return;
        }
        if (!isolated)
        {
            try
            {
                WindowHost.MigrateStartup();
            }
            catch (Exception e) when (e is UnauthorizedAccessException or System.Security.SecurityException or IOException)
            {
                model.SetError("Couldn't update Windows startup. Toggle Run at Windows startup in the tray to try again.");
            }
        }
        MakeTray();
        window.SourceInitialized += (_, _) => { WindowHost.ApplyTitleTheme(window); if (settings.Compact) WindowHost.Dock(window); };
        if (args.Contains("--start-hidden"))
            new WindowInteropHelper(window).EnsureHandle();
        else
            WindowHost.Show(window);
        await window.InitializeModel();
        SystemEvents.UserPreferenceChanged += OnSystemPreference;
        if (args.Contains("--verify"))
        {
            object report;
            try
            {
                report = await NativeChecks.Run(window, model);
            }
            catch (Exception e) { report = new { ok = false, error = e.ToString(), hardwareAccessed = false }; Environment.ExitCode = 1; }
            File.WriteAllText(Option("--report") ?? Path.Combine(directory, "checks.json"), JsonSerializer.Serialize(report, new JsonSerializerOptions { WriteIndented = true }));
            await ExitApp();
            return;
        }
        if (args.Contains("--smoke"))
        {
            await Task.Delay(2500);
            var bounds = new
            {
                window.Width,
                window.Height,
                window.Left,
                window.Top
            };
            window.Close();
            bool xHides = !window.IsVisible;
            WindowHost.Show(window);
            await Task.Delay(150);
            bool reopens = window.IsVisible && WindowHost.NativeVisible(window);
            bool foregroundAtClick = WindowHost.Foreground(window);
            WindowHost.Toggle(window);
            bool trayHides = !window.IsVisible;
            bool trayBranchCorrect = foregroundAtClick ? trayHides : window.IsVisible;
            WindowHost.Toggle(window);
            bool trayShows = window.IsVisible;
            File.WriteAllText(Option("--report") ?? Path.Combine(directory, "smoke.json"), JsonSerializer.Serialize(new
            {
                xHides,
                reopens,
                trayHides,
                foregroundAtClick,
                trayBranchCorrect,
                trayShows,
                bounds,
                window.MediaReadSucceeded,
                window.HasMediaSession,
                snapshot = model.Snapshot.ValueKind == JsonValueKind.Undefined ? (object?)null : model.Snapshot
            }, new JsonSerializerOptions { WriteIndented = true }));
            await ExitApp();
        }
    }
    static List<object> Inspect(DependencyObject root)
    {
        var result = new List<object>();
        void Walk(DependencyObject node)
        {
            if (node is FrameworkElement e && (e is Button || e is Slider || e is TextBlock || !string.IsNullOrEmpty(AutomationProperties.GetAutomationId(e))) && e.IsVisible)
            {
                var p = e.TranslatePoint(new Point(), window);
                result.Add(new
                {
                    name = AutomationProperties.GetName(e),
                    id = AutomationProperties.GetAutomationId(e),
                    text = (e as TextBlock)?.Text,
                    type = e.GetType().Name,
                    x = p.X,
                    y = p.Y,
                    width = e.ActualWidth,
                    height = e.ActualHeight,
                    enabled = e.IsEnabled,
                    baseline = (e as TextBlock)?.BaselineOffset,
                    font = (e as TextBlock)?.FontFamily.Source
                });
            }
            for (int i = 0; i < VisualTreeHelper.GetChildrenCount(node); i++)
                Walk(VisualTreeHelper.GetChild(node, i));
        }
        Walk(root);
        return result;
    }
    static void CaptureComposite(Window main, Window dialog, string path)
    {
        BitmapSource Render(Window value)
        {
            var bitmap = new RenderTargetBitmap((int)Math.Ceiling(value.ActualWidth), (int)Math.Ceiling(value.ActualHeight), 96, 96, PixelFormats.Pbgra32);
            bitmap.Render(value);
            return bitmap;
        }
        var visual = new DrawingVisual();
        using (var dc = visual.RenderOpen())
        {
            dc.DrawImage(Render(main), new Rect(0, 0, main.ActualWidth, main.ActualHeight));
            dc.DrawImage(Render(dialog), new Rect((main.ActualWidth - dialog.ActualWidth) / 2, (main.ActualHeight - dialog.ActualHeight) / 2, dialog.ActualWidth, dialog.ActualHeight));
        }
        var composite = new RenderTargetBitmap((int)main.ActualWidth, (int)main.ActualHeight, 96, 96, PixelFormats.Pbgra32);
        composite.Render(visual);
        var encoder = new PngBitmapEncoder();
        encoder.Frames.Add(BitmapFrame.Create(composite));
        using var output = File.Create(path);
        encoder.Save(output);
    }
    void MakeTray()
    {
        var assembly = Assembly.GetExecutingAssembly();
        using var stream = assembly.GetManifestResourceStream(assembly.GetManifestResourceNames().Single(x => x.EndsWith("soundbar.ico")))!;
        tray = new Forms.NotifyIcon { Icon = new System.Drawing.Icon(stream), Text = "TCL Soundbar Control", Visible = true };
        bool activeOnPress = false;
        tray.MouseDown += (_, e) => { if (e.Button == Forms.MouseButtons.Left) activeOnPress = Dispatcher.Invoke(() => WindowHost.Foreground(window!)); };
        tray.MouseClick += (_, e) => { if (e.Button == Forms.MouseButtons.Left) Dispatcher.Invoke(() => WindowHost.Toggle(window!, activeOnPress)); };
        var menu = new Forms.ContextMenuStrip();
        menu.Items.Add("Open", null, (_, _) => Dispatcher.Invoke(() => WindowHost.Show(window!)));
        var top = new Forms.ToolStripMenuItem("Always on top") { CheckOnClick = true, Checked = settings.AlwaysOnTop };
        top.Click += (_, _) => Dispatcher.Invoke(() => SetTopmost(top.Checked));
        menu.Items.Add(top);
        var startup = new Forms.ToolStripMenuItem("Run at Windows startup") { CheckOnClick = true, Checked = WindowHost.StartupEnabled };
        startup.Click += (_, _) => { try { WindowHost.SetStartup(startup.Checked); } catch (Exception e) { Dispatcher.Invoke(() => model!.SetError(e.Message)); startup.Checked = WindowHost.StartupEnabled; } };
        menu.Items.Add(startup);
        menu.Opening += (_, _) => { top.Checked = settings.AlwaysOnTop; startup.Checked = WindowHost.StartupEnabled; };
        menu.Items.Add(new Forms.ToolStripSeparator());
        menu.Items.Add("Exit", null, async (_, _) => await Dispatcher.InvokeAsync(ExitApp).Task.Unwrap());
        tray.ContextMenuStrip = menu;
    }
    public static void SetTopmost(bool value)
    {
        settings.AlwaysOnTop = value;
        if (window != null)
            window.Topmost = value;
        settings.Save();
    }
    async Task Listen()
    {
        while (!lifetime.IsCancellationRequested)
        {
            try
            {
                using var pipe = new NamedPipeServerStream("TCLSoundbar-WpfPreview", PipeDirection.In, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
                await pipe.WaitForConnectionAsync(lifetime.Token);
                using var request = CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token);
                request.CancelAfter(TimeSpan.FromSeconds(2));
                var command = new byte[1];
                if (await pipe.ReadAsync(command, request.Token) != 1)
                    continue;
                if (command[0] == 2)
                {
                    await Dispatcher.InvokeAsync(ExitApp).Task.Unwrap();
                    break;
                }
                if (command[0] == 1)
                    await Dispatcher.InvokeAsync(() => { if (window != null) WindowHost.Show(window); });
            }
            catch (OperationCanceledException) { if (lifetime.IsCancellationRequested) break; }
            catch (IOException) { }
        }
    }
    void OnSystemPreference(object sender, UserPreferenceChangedEventArgs e)
    {
        if (settings.Theme == "System")
            Dispatcher.BeginInvoke(() => window?.ChangeTheme("System"));
    }
    async Task ExitApp()
    {
        if (Exiting)
            return;
        Exiting = true;
        lifetime.Cancel();
        SystemEvents.UserPreferenceChanged -= OnSystemPreference;
        tray?.Dispose();
        if (model != null)
            await model.DisposeAsync();
        window?.Close();
        mutex?.Dispose();
        Shutdown();
    }
}
