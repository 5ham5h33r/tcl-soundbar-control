using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;

namespace Soundbar.Desktop;

internal sealed partial class MainWindow : Window
{
    readonly ControllerModel model;
    readonly DesktopSettings settings;
    readonly MediaService media = new();
    readonly bool capture;
    readonly List<(Button button, string key, int value)> selections = [];
    readonly List<UIElement> deviceControls = [];
    readonly List<(Slider slider, TextBlock value, string key)> sliders = [];
    readonly List<(Button button, string key)> switches = [];
    readonly List<Action> refreshers = [];
    Grid shell = null!, toolbar = null!;
    StackPanel body = null!, footer = null!;
    TextBlock errorText = null!, volumeText = null!, sourceText = null!, modeText = null!;
    ContentControl sourceGlyph = null!, modeGlyph = null!, mutedGlyph = null!;
    Button connect = null!, expand = null!, connectionArrow = null!;
    StackPanel mediaPanel = null!;
    Button? quickPrevious, quickPlay, quickNext;
    MediaState? mediaState;
    string mediaFingerprint = "";
    bool updating, dragging, narrow = true;
    string adjust = "volume";
    SelectionMarker? modeMarker;
    readonly List<(SelectionMarker marker, List<(Button button, int value)> buttons)> sourceMarkers = [];
    string? lastView;
    Window? activeDialog;
    Popup? activePopup;
    FrameworkElement? suppressPopupAnchor;
    Border connectionGroup = null!;
    bool initialized;
    bool modelReady, openedControls;
    bool mediaBusy;
    internal bool MediaReadSucceeded
    {
        get; private set;
    }
    internal bool HasMediaSession => mediaState != null;
    internal Popup? CurrentPopover => activePopup;
    public bool Compact => settings.Compact;
    public bool Remote => settings.View == "Remote";
    bool Large => !narrow && ActualWidth >= 1100 && ActualHeight >= 850;
    internal WindowState RestoreState { get; private set; } = WindowState.Normal;
    DateTime lastDeactivated = DateTime.MinValue;
    public bool RecentlyActive => DateTime.UtcNow - lastDeactivated < TimeSpan.FromMilliseconds(500);
    public MainWindow(ControllerModel model, DesktopSettings settings, bool capture)
    {
        this.model = model;
        this.settings = settings;
        this.capture = capture;
        Title = "TCL S55H - Soundbar control" + (model.Demo ? " (demo)" : model.Observe ? " (read only)" : "");
        FontFamily = new FontFamily("Segoe UI Variable Text, Segoe UI");
        FontSize = 13;
        MinWidth = 370;
        MinHeight = 360;
        Width = settings.Compact ? 410.5 : 1100;
        Height = settings.Compact ? 664 : 760;
        SetResourceReference(BackgroundProperty, "Bg");
        SetResourceReference(ForegroundProperty, "Text");
        Topmost = settings.AlwaysOnTop;
        Deactivated += (_, _) => { lastDeactivated = DateTime.UtcNow; if (activePopup != null) activePopup.IsOpen = false; };
        IsVisibleChanged += (_, _) => { if (!IsVisible && activePopup != null) activePopup.IsOpen = false; if (IsVisible && modelReady && !openedControls) { openedControls = true; model.AllowAutomaticReconnect(); } };
        PreviewMouseDown += (_, _) => { if (activePopup?.IsOpen == true && activePopup.Child is FrameworkElement popupBody && !popupBody.IsMouseOver) { suppressPopupAnchor = activePopup.PlacementTarget is FrameworkElement anchor && anchor.IsMouseOver ? anchor : null; activePopup.IsOpen = false; } };
        UseLayoutRounding = false;
        SnapsToDevicePixels = false;
        Build();
        model.Changed += Update;
        Closed += (_, _) => model.Changed -= Update;
        Loaded += async (_, _) =>
        {
            Update();
            await InitializeModel();
        };
        SizeChanged += (_, _) =>
        {
            var next = settings.Compact || ActualWidth < 740;
            if (next != narrow)
            {
                narrow = next;
                Build();
            }
        };
        Closing += (_, e) => { if (!App.Exiting && !capture) { e.Cancel = true; Hide(); } };
        StateChanged += (_, _) => { if (WindowState == WindowState.Minimized && !capture) { Hide(); WindowState = RestoreState; } else if (WindowState != WindowState.Minimized) RestoreState = WindowState; };
    }
    internal async Task InitializeModel()
    {
        if (initialized || capture)
            return;
        initialized = true;
        WindowHost.ApplyTitleTheme(this);
        await model.Start(false);
        modelReady = true;
        if (IsVisible && !openedControls)
        {
            openedControls = true;
            model.AllowAutomaticReconnect();
        }
        _ = PollMedia();
    }
    void Build()
    {
        narrow = settings.Compact || ActualWidth < 740;
        mediaFingerprint = "";
        selections.Clear();
        deviceControls.Clear();
        sliders.Clear();
        switches.Clear();
        refreshers.Clear();
        modeMarker = null;
        sourceMarkers.Clear();
        shell = new Grid { Margin = narrow ? new Thickness(12, 6, 12, 6) : new Thickness(ActualWidth > 1100 ? 28 : 20, ActualHeight > 700 ? 16 : 8, ActualWidth > 1100 ? 28 : 20, 8) };
        if (Large)
            shell.Margin = new Thickness(28, 36, 28, 8);
        shell.MaxWidth = (settings.Compact ? 430 : 1280) - shell.Margin.Left - shell.Margin.Right;
        shell.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        shell.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        shell.RowDefinitions.Add(new RowDefinition { Height = narrow ? new GridLength(1, GridUnitType.Star) : GridLength.Auto });
        shell.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        Content = shell;
        Toolbar().In(shell, 0);
        errorText = UI.Text(model.Error, 13, "Error");
        errorText.Margin = new Thickness(2, 4, 2, 8);
        if (narrow)
            errorText.In(shell, 0, 1);
        else
        {
            var feedback = UI.Columns(1, -1);
            feedback.Height = 52;
            errorText.In(feedback, 0);
            var choose = UI.Button("Choose soundbar", "bluetooth", SelectSoundbar);
            choose.Height = 44;
            choose.VerticalAlignment = VerticalAlignment.Top;
            choose.In(feedback, 1);
            feedback.In(shell, 0, 1);
        }
        body = UI.Stack();
        if (Remote)
            body.Children.Add(RemoteSurface());
        else
            body.Children.Add(ControlsSurface());
        var scroll = new ScrollViewer { Content = body, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled, Padding = new Thickness(0, 0, 0, 2) };
        scroll.In(shell, 0, 2);
        footer = UI.Row();
        footer.HorizontalAlignment = HorizontalAlignment.Stretch;
        var footerGrid = UI.Columns(-1, -1, 1, -1);
        footerGrid.Height = narrow ? 44 : 52;
        var helpButton = UI.Button("Connection help", "help", Help, narrow);
        helpButton.In(footerGrid, 0);
        var detailsButton = UI.Button("Device & connection details", "settings", SettingsDialog, narrow);
        detailsButton.In(footerGrid, 1);
        if (!narrow)
            foreach (var button in new[] { helpButton, detailsButton })
            {
                button.Padding = new Thickness(0, 8, 0, 8);
                button.Height = 44;
                button.VerticalAlignment = VerticalAlignment.Center;
                button.Margin = new Thickness(0, 0, 16, 0);
                if (button.Content is StackPanel row)
                {
                    foreach (var glyph in row.Children.OfType<Glyph>())
                    {
                        glyph.Width = glyph.Height = 18;
                        glyph.Ink = Theme.Brush("Muted");
                        glyph.Margin = new Thickness(0, 0, 8, 0);
                    }
                    foreach (var text in row.Children.OfType<TextBlock>())
                        text.SetResourceReference(TextBlock.ForegroundProperty, "Muted");
                }
            }
        var appearance = UI.Button("Appearance", "appearance", Appearance, narrow);
        if (narrow)
            appearance.In(footerGrid, 3);
        else
        {
            var appearanceTools = UI.Row();
            var demoButton = UI.Button(model.Demo ? "Exit demo" : "Try demo", "preview", async () => { if (model.Demo) await model.ExitDemo(); else model.EnterDemo(); });
            appearanceTools.Children.Add(demoButton);
            refreshers.Add(() => { demoButton.Visibility = (model.Status == "disconnected" || model.Demo) && !model.Observe && !capture ? Visibility.Visible : Visibility.Collapsed; if (demoButton.Content is StackPanel row) row.Children.OfType<TextBlock>().Last().Text = model.Demo ? "Exit demo" : "Try demo"; UI.Name(demoButton, model.Demo ? "Exit demo" : "Try demo"); });
            var appearanceLabel = UI.Row(new Glyph("appearance", 18) { Ink = Theme.Brush("Muted"), Margin = new Thickness(0, 0, 8, 0) }, UI.Text("Appearance", 13, "Muted"));
            appearanceLabel.Margin = new Thickness(0, 0, 8, 0);
            appearanceTools.Children.Add(appearanceLabel);
            var themes = new ComboBox { ItemsSource = new[] { "System", "Light", "Dark" }, SelectedItem = settings.Theme, MinHeight = 44, MinWidth = 78, Padding = new Thickness(10), FontSize = 14, Margin = new Thickness(0, 0, 0, 0) };
            themes.SetResourceReference(Control.ForegroundProperty, "Text");
            themes.SetResourceReference(Control.BackgroundProperty, "Bg");
            themes.SetResourceReference(Control.BorderBrushProperty, "Muted");
            UI.Name(themes, "Appearance");
            themes.SelectionChanged += (_, _) => { if (themes.SelectedItem is string theme && theme != settings.Theme) ChangeTheme(theme); };
            appearanceTools.Children.Add(themes);
            appearanceTools.In(footerGrid, 3);
        }
        footer.Children.Add(footerGrid);
        footer.In(shell, 0, 3);
        footerGrid.Width = double.NaN;
        footer.HorizontalAlignment = HorizontalAlignment.Stretch;
        // A Grid, rather than a horizontal StackPanel, lets the appearance action stay at the right edge.
        footer.Children.Remove(footerGrid);
        shell.Children.Remove(footer);
        footerGrid.In(shell, 0, 3);
        Update();
    }
    UIElement Toolbar()
    {
        toolbar = UI.Columns(narrow ? -1 : 1, narrow ? 1 : -1, -1, -1);
        toolbar.Margin = new Thickness(0, 0, 0, narrow ? 8 : 0);
        toolbar.Height = narrow ? 48 : 56;
        if (!narrow)
        {
            var brand = UI.Text("TCL S55H", 24, "Text", FontWeights.SemiBold);
            brand.FontFamily = new FontFamily("Bahnschrift");
            brand.LineHeight = 24;
            var status = UI.Text("", 13, "Muted");
            var dot = new System.Windows.Shapes.Ellipse { Width = 5, Height = 5, Margin = new Thickness(0, 0, 8, 0), Fill = new SolidColorBrush(Color.FromRgb(108, 203, 95)) };
            var device = UI.Stack(brand, UI.Row(dot, status));
            brand.Margin = new Thickness(0, 0, 0, 5);
            device.In(toolbar, 0);
            refreshers.Add(() => { status.Text = model.Demo && !capture ? "Demo mode" : model.Connected ? "Connected" : model.Status == "connecting" ? "Connecting..." : "Not connected"; dot.Fill = new SolidColorBrush(model.Demo && !capture ? Color.FromRgb(252, 225, 0) : Color.FromRgb(108, 203, 95)); });
        }
        var views = UI.Columns(1, 1);
        var viewButtons = new Dictionary<string, Button>();
        foreach (var (label, icon) in new[] { ("Controls", "controls"), ("Remote", "remote") })
        {
            var button = UI.Button(label, icon, () => { settings.View = label; settings.Save(); Build(); });
            button.Padding = narrow ? new Thickness(6) : new Thickness(10, 8, 10, 8);
            button.BorderThickness = new Thickness(0);
            button.Content = UI.Row(new Glyph(icon, narrow ? 16 : 22) { Margin = new Thickness(0, 0, narrow ? 6 : 8, 0) }, UI.Text(label, narrow ? 12 : 14));
            button.Width = narrow ? 83.234375 : 101.953125;
            button.Height = 44;
            button.Margin = label == "Controls" ? new Thickness(0, 0, 4, 0) : new Thickness(0);
            UI.Name(button, label + " view");
            button.In(views, label == "Controls" ? 0 : 1);
            viewButtons[label] = button;
        }
        var viewMarker = new SelectionMarker(views, 2);
        if (lastView != null && lastView != settings.View)
            viewMarker.Select(viewButtons[lastView]);
        viewMarker.Select(viewButtons[settings.View]);
        lastView = settings.View;
        var tabs = UI.Surface(views, 7, "Inset", new Thickness(narrow ? 1 : 3));
        tabs.BorderThickness = new Thickness(1);
        tabs.SetResourceReference(Border.BorderBrushProperty, "Border");
        tabs.In(toolbar, narrow ? 0 : 1);
        expand = UI.Button(narrow && settings.Compact ? "Expand" : "Compact", settings.Compact ? "expand" : "compact", ToggleCompact, true);
        expand.Width = expand.MinWidth = narrow ? 36 : 100;
        expand.Height = expand.MinHeight = narrow ? 36 : 44;
        expand.VerticalAlignment = VerticalAlignment.Center;
        expand.Padding = narrow ? new Thickness(0) : new Thickness(10, 6, 10, 6);
        expand.Content = narrow ? new Glyph(settings.Compact ? "expand" : "compact", 18) : UI.Row(new Glyph("compact", 20) { Margin = new Thickness(0, 0, 8, 0) }, UI.Text("Compact", 13));
        expand.Margin = new Thickness(8, 0, narrow ? 8 : 16, 0);
        expand.SetResourceReference(Button.BorderBrushProperty, "Border");
        expand.In(toolbar, 2);
        var split = UI.Columns(1, -1);
        connect = UI.Button("Connect", "bluetooth", async () =>
        {
            if (model.Demo && !capture)
            {
                await model.ExitDemo();
                if (model.SavedId == null)
                    SelectSoundbar();
                else
                    await model.Connect();
            }
            else if (model.Connected)
                await model.Disconnect();
            else if (model.SavedId == null && !model.Demo)
                SelectSoundbar();
            else
                await model.Connect();
        });
        connect.Tag = "SplitMain";
        connect.Padding = narrow ? new Thickness(4, 6, 8, 6) : new Thickness(14, 8, 14, 8);
        connect.In(split, 0);
        var arrow = UI.Button("Connection options", "chevron", () =>
        {
            var item = UI.Button("Select soundbar", "scan", () => { activePopup?.SetCurrentValue(Popup.IsOpenProperty, false); SelectSoundbar(); });
            item.HorizontalContentAlignment = HorizontalAlignment.Left;
            item.Padding = new Thickness(10, 8, 10, 8);
            OpenPopover(item, split, 200, false, "Connection options");
        }, true);
        connectionArrow = arrow;
        arrow.Tag = "SplitArrow";
        arrow.Width = arrow.MinWidth = 26;
        arrow.Height = 44;
        arrow.Content = new Glyph("chevron", 12) { RenderTransformOrigin = new Point(.5, .5), RenderTransform = new RotateTransform(90) };
        arrow.Padding = new Thickness(4);
        arrow.BorderThickness = new Thickness(1, 0, 0, 0);
        arrow.SetResourceReference(Button.BorderBrushProperty, "Border");
        arrow.In(split, 1);
        var group = UI.Surface(split, 8, "Bg", new Thickness(0));
        connectionGroup = group;
        group.Height = 44;
        group.Width = narrow ? 127.328125 : 153.734375;
        group.BorderThickness = new Thickness(0);
        group.In(toolbar, 3);
        return toolbar;
    }
    UIElement ControlsSurface()
    {
        var columns = UI.Columns(1, 1);
        columns.ColumnDefinitions[1].Width = new GridLength(narrow ? 0 : ActualWidth > 1100 ? 340 : 310);
        var listening = UI.Stack();
        var readout = UI.Columns(1, 1);
        readout.ColumnDefinitions[0].Width = new GridLength(narrow ? 100 : ActualWidth > 1100 ? 170 : 140);
        readout.ColumnDefinitions.Insert(1, new ColumnDefinition { Width = new GridLength(narrow ? 10 : ActualWidth > 1100 ? 24 : 16) });
        readout.Height = narrow ? 68 : Large ? 100 : 85.78125;
        var volumeLabel = UI.Row(UI.Tracked("VOLUME", 12, 1, "Muted", FontWeights.Medium));
        mutedGlyph = new ContentControl { Margin = new Thickness(6, 0, 0, 0) };
        volumeLabel.Children.Add(mutedGlyph);
        volumeText = UI.Tracked("--", narrow ? 44 : 60, -3, "Accent", FontWeights.Normal);
        volumeText.FontFamily = new FontFamily("Bahnschrift");
        volumeText.LineHeight = narrow ? 44 : 60;
        System.Windows.Documents.Typography.SetNumeralAlignment(volumeText, FontNumeralAlignment.Tabular);
        var maximum = UI.Text("/ 100", narrow ? 11 : 13, "Muted");
        maximum.Margin = new Thickness(narrow ? 4 : 6, 0, 0, narrow ? 6.8 : 8.8);
        maximum.VerticalAlignment = VerticalAlignment.Bottom;
        var volumeNumber = UI.Row(volumeText, maximum);
        var volumeStack = UI.Stack(volumeLabel, volumeNumber);
        volumeStack.VerticalAlignment = VerticalAlignment.Center;
        volumeStack.In(readout, 0);
        double sourceSize = narrow ? 20 : ActualWidth <= 1100 ? 27 : 30;
        sourceText = UI.Tracked("Not connected", sourceSize, -.4, "Text", FontWeights.Medium);
        sourceText.FontFamily = new FontFamily("Bahnschrift");
        sourceText.LineHeight = sourceSize * 1.2;
        sourceText.TextTrimming = TextTrimming.None;
        sourceText.TextWrapping = TextWrapping.NoWrap;
        sourceGlyph = new ContentControl { VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(0, 0, 6, 0) };
        modeText = UI.Text("--", narrow ? 13 : 14);
        modeGlyph = new ContentControl { VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(5, 0, 6, 0) };
        var inputLabel = UI.Tracked("INPUT", 12, 1, "Muted", FontWeights.Medium);
        inputLabel.Margin = new Thickness(0, 0, 0, narrow ? 3 : 7);
        var inputSource = UI.Row(sourceGlyph, sourceText);
        inputSource.Height = narrow ? 24 : 32.390625;
        inputSource.Margin = new Thickness(0, 0, 0, narrow ? 3 : 7);
        var inputMode = UI.Row(UI.Text("Sound mode", 12, "Muted"), modeGlyph, modeText);
        inputMode.Height = narrow ? 18.1875 : 22.59375;
        var input = UI.Stack(inputLabel, inputSource, inputMode);
        input.VerticalAlignment = VerticalAlignment.Center;
        input.In(readout, 2);
        listening.Children.Add(UI.Surface(readout, 8, "Readout", narrow ? new Thickness(18, 6, 10, 6) : new Thickness(ActualWidth > 1100 ? 24 : 20, 16, ActualWidth > 1100 ? 24 : 20, 16)));
        var volumeRow = UI.Columns(-1, 1, -1);
        volumeRow.Margin = new Thickness(0, narrow ? 4 : 8, 0, 0);
        volumeRow.Height = 44;
        var minus = DeviceButton("Decrease volume", "minus", async () => await model.Control(12), true);
        minus.Style = (Style)Application.Current.Resources["StepKey"];
        minus.In(volumeRow, 0);
        var volumeSlider = MakeSlider("volume", 0, 100);
        volumeSlider.Margin = new Thickness(8, 0, 8, 0);
        volumeSlider.In(volumeRow, 1);
        var plus = DeviceButton("Increase volume", "plus", async () => await model.Control(11), true);
        plus.Style = (Style)Application.Current.Resources["StepKey"];
        plus.In(volumeRow, 2);
        listening.Children.Add(volumeRow);
        mediaPanel = UI.Stack();
        listening.Children.Add(mediaPanel);
        RenderMedia();
        var quick = UI.Columns(-1, -1, 1, -1, -1, -1);
        var mute = DeviceButton("Mute or unmute soundbar", "mute", async () => await model.Toggle("mute"), true);
        mute.Content = new Glyph("mute", 18);
        mute.In(quick, 0);
        var power = DeviceButton("Soundbar power", "power", async () => await model.Control(6), true);
        power.Content = new Glyph("power", 18);
        power.Margin = new Thickness(6, 0, 0, 0);
        power.In(quick, 1);
        if (!narrow)
        {
            mute.Content = UI.Row(new Glyph("mute", 18) { Margin = new Thickness(0, 0, 8, 0) }, UI.Text("Mute", 14));
            mute.Padding = new Thickness(8);
            power.Padding = new Thickness(8);
            var powerState = UI.Text("Powered on", 14);
            power.Content = UI.Row(new Glyph("power", 18) { Margin = new Thickness(0, 0, 8, 0) }, powerState);
            refreshers.Add(() => powerState.Text = model.Value("power") switch { 0 => "Standby", 1 => "Powered on", 2 => "Starting...", 3 => "Going to standby...", _ => "Power unknown" });
        }
        quickPrevious = DeviceButton("Previous track", "previous", () => Playback("previous"), true);
        quickPrevious.In(quick, 3);
        quickPlay = DeviceButton("Play or pause", "pause", () => Playback("playPause"), true);
        quickPlay.In(quick, 4);
        quickNext = DeviceButton("Next track", "next", () => Playback("next"), true);
        quickNext.In(quick, 5);
        quickPrevious.Margin = new Thickness(0, 0, 4, 0);
        quickPlay.Margin = new Thickness(0, 0, 4, 0);
        listening.Children.Add(quick);
        var sourceHeading = Heading("Input");
        sourceHeading.Margin = new Thickness(0, narrow ? 6 : Large ? 40 : 32, 0, narrow ? 4 : 16);
        listening.Children.Add(sourceHeading);
        listening.Children.Add(SourceChoices());
        var modeHeading = Heading("Sound mode");
        modeHeading.Margin = new Thickness(0, narrow ? 4 : Large ? 20 : 16, 0, narrow ? 4 : 16);
        listening.Children.Add(modeHeading);
        listening.Children.Add(ModeChoices());
        if (narrow)
        {
            var sound = UI.Button("Sound settings", "controls", SoundSettings);
            sound.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            var soundRow = UI.Columns(-1, 1, -1);
            new Glyph("controls", 20).In(soundRow, 0);
            var soundName = UI.Text("Sound settings", 14);
            soundName.Margin = new Thickness(12, 0, 0, 0);
            soundName.In(soundRow, 1);
            new Glyph("chevron", 16).In(soundRow, 2);
            sound.Content = soundRow;
            sound.Margin = new Thickness(-10, 6, -10, 0);
            sound.Padding = new Thickness(10, 6, 10, 6);
            sound.BorderThickness = new Thickness(0, 1, 0, 0);
            sound.SetResourceReference(Button.BorderBrushProperty, "Border");
            listening.Children.Add(sound);
        }
        var instrument = UI.Surface(listening, 14, "Surface", narrow ? new Thickness(10, 8, 10, 0) : Large ? new Thickness(28) : new Thickness(24, 20, 24, 12));
        if (!narrow)
            instrument.CornerRadius = new CornerRadius(14, 0, 0, 14);
        instrument.In(columns, 0);
        AutomationProperties.SetAutomationId(instrument, "listening-panel");
        AutomationProperties.SetAutomationId(readout, "readout-content");
        AutomationProperties.SetAutomationId(quick, "volume-actions");
        AutomationProperties.SetAutomationId(volumeRow, "volume-scale");
        if (!narrow)
        {
            var settingsPanel = UI.Surface(SoundOptions(), 0, "Inset", new Thickness(Large ? 28 : 20));
            settingsPanel.CornerRadius = new CornerRadius(0, 14, 14, 0);
            settingsPanel.In(columns, 1);
        }
        return columns;
    }
    UIElement SourceChoices(bool inDialog = false)
    {
        var grid = new Grid();
        for (int i = 0; i < (inDialog ? 3 : 5); i++)
        {
            if (i > 0)
                grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(inDialog ? 8 : narrow ? 4 : 8) });
            grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        }
        var sourceButtons = new List<(Button button, int value)>();
        sourceMarkers.Add((new SelectionMarker(grid, inDialog ? 5 : 9, inDialog ? 3 : 1, underline: true), sourceButtons));
        for (var i = 0; i < ControllerModel.Sources.Length; i++)
        {
            var source = ControllerModel.Sources[i];
            var label = UI.Text(source.name == "HDMI eARC" && narrow && !inDialog ? "HDMI\neARC" : source.name, 13);
            label.TextAlignment = TextAlignment.Center;
            var icon = new Glyph(source.icon);
            icon.HorizontalAlignment = HorizontalAlignment.Center;
            var stack = UI.Stack(icon, label);
            label.Margin = new Thickness(0, 3, 0, 0);
            var b = ChoiceButton(source.name + " input", null, async () => await model.Set("source", source.id));
            var contents = new Grid();
            stack.VerticalAlignment = inDialog ? VerticalAlignment.Center : VerticalAlignment.Top;
            contents.Children.Add(stack);
            b.Content = contents;
            sourceButtons.Add((b, source.id));
            b.Padding = new Thickness(1, 5, 1, 6);
            b.MinHeight = inDialog ? 76 : narrow ? 72.375 : 68.59375;
            b.VerticalAlignment = VerticalAlignment.Stretch;
            b.VerticalContentAlignment = VerticalAlignment.Stretch;
            b.Margin = new Thickness(0);
            selections.Add((b, "source", source.id));
            b.In(grid, inDialog ? i % 3 * 2 : i * 2, inDialog ? i / 3 * 2 : 0);
        }
        if (inDialog)
        {
            grid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(76) });
            grid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(8) });
            grid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(76) });
            grid.Margin = new Thickness(0, 16, 0, 16);
        }
        return grid;
    }
    UIElement ModeChoices()
    {
        var grid = new Grid();
        int count = narrow ? 3 : 6;
        for (int i = 0; i < count; i++)
        {
            if (i > 0)
                grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(4) });
            grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        }
        grid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(44) });
        if (narrow)
        {
            grid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(4) });
            grid.RowDefinitions.Add(new RowDefinition { Height = new GridLength(44) });
        }
        modeMarker = new SelectionMarker(grid, narrow ? 5 : 11, narrow ? 3 : 1);
        if (!narrow)
            grid.SizeChanged += (_, _) => { double[] basis = [127.890625, 112.0625, 111.296875, 107.421875, 110.125, 113.203125]; for (int i = 0; i < 6; i++) grid.ColumnDefinitions[i * 2].Width = new GridLength(Math.Max(50, basis[i] + (grid.ActualWidth - 702) / 6)); };
        for (var i = 0; i < ControllerModel.Modes.Length; i++)
        {
            var mode = ControllerModel.Modes[i];
            var b = ChoiceButton(mode.name, mode.icon, async () => await model.Set("eq", mode.id));
            b.Padding = new Thickness(5, 4, 5, 4);
            b.Content = UI.Row(new Glyph(mode.icon, 18) { Margin = new Thickness(0, 0, 5, 0) }, UI.Text(mode.name, 13));
            b.Margin = new Thickness(0);
            selections.Add((b, "eq", mode.id));
            b.In(grid, (narrow ? i % 3 : i) * 2, narrow ? i / 3 * 2 : 0);
        }
        return grid;
    }
    TextBlock Heading(string text)
    {
        var heading = UI.Text(text, 13, "Text", FontWeights.SemiBold);
        heading.Margin = new Thickness(0, 7, 0, 4);
        return heading;
    }
    Button DeviceButton(string name, string? icon, Action action, bool iconOnly = false)
    {
        var b = UI.Button(name, icon, action, iconOnly);
        deviceControls.Add(b);
        return b;
    }
    Button ChoiceButton(string name, string? icon, Action action)
    {
        var row = UI.Row();
        if (icon != null)
            row.Children.Add(new Glyph(icon) { Margin = new Thickness(0, 0, 7, 0) });
        row.Children.Add(UI.Text(name));
        var b = new ReportedButton { Content = row, Style = (Style)Application.Current.Resources[typeof(Button)], ToolTip = name };
        UI.Name(b, name);
        b.Click += (_, _) => action();
        deviceControls.Add(b);
        return b;
    }
    Slider MakeSlider(string key, int min, int max, TextBlock? value = null)
    {
        var slider = new AudioSlider { Minimum = min, Maximum = max, TickFrequency = 1, IsSnapToTickEnabled = true, IsMoveToPointEnabled = true, SmallChange = 1, LargeChange = key == "volume" ? 5 : 1, CommitAutomationValue = async value => await model.Set(key, value) };
        UI.Name(slider, key == "volume" ? "Soundbar volume" : char.ToUpper(key[0]) + key[1..]);
        var output = value ?? UI.Text("--");
        sliders.Add((slider, output, key));
        deviceControls.Add(slider);
        slider.AddHandler(Thumb.DragStartedEvent, new DragStartedEventHandler((_, _) => dragging = true));
        slider.AddHandler(Thumb.DragCompletedEvent, new DragCompletedEventHandler(async (_, _) => { dragging = false; await model.Set(key, (int)slider.Value); }));
        slider.PreviewMouseLeftButtonUp += async (_, _) => { if (!dragging && !updating) await model.Set(key, (int)slider.Value); };
        slider.PreviewKeyUp += async (_, e) => { if (e.Key is Key.Left or Key.Right or Key.Up or Key.Down or Key.Home or Key.End or Key.PageDown or Key.PageUp) await model.Set(key, (int)slider.Value); };
        slider.ValueChanged += (_, _) => { if (!updating) { output.Text = FormatValue(key, (int)slider.Value); if (key == "volume" && !Remote) volumeText.Text = output.Text; } };
        return slider;
    }
    UIElement SoundOptions(bool inDialog = false)
    {
        var stack = UI.Stack();
        var heading = UI.Columns(1, -1);
        var tone = UI.Text("Tone", 14, "Muted", FontWeights.Medium);
        tone.In(heading, 0);
        UI.Text("0 is neutral", 13, "Muted").In(heading, 1);
        heading.Height = inDialog ? 21 : 19.59375;
        heading.Margin = new Thickness(0, 0, 0, 8);
        if (inDialog)
            stack.Margin = new Thickness(0, 8, 0, 0);
        stack.Children.Add(heading);
        foreach (var key in new[] { "bass", "treble" })
        {
            var row = UI.Columns(-1, -1, 1, -1, -1, -1, -1);
            row.ColumnDefinitions[1].Width = new GridLength(8);
            row.ColumnDefinitions[3].Width = new GridLength(8);
            row.ColumnDefinitions[5].Width = new GridLength(8);
            row.Height = inDialog ? 49 : 48.59375;
            var label = UI.Row(new Glyph("tone-" + key, 18) { Margin = new Thickness(0, 0, 8, 0) }, UI.Text(key == "bass" ? "Bass" : "Treble", 14));
            label.Width = 72;
            label.In(row, 0);
            var output = UI.Text("0", 13);
            output.Width = 24;
            output.TextAlignment = TextAlignment.Right;
            var slider = MakeSlider(key, -6, 6, output);
            slider.In(row, 2);
            output.In(row, 4);
            var reset = DeviceButton("Reset " + key + " to 0", "refresh", async () => await model.Set(key, 0));
            reset.Width = 44;
            reset.MinWidth = 44;
            reset.Padding = new Thickness(0);
            reset.Content = UI.Row(new Glyph("refresh", 18), UI.Text(" 0", 13, "Muted"));
            reset.In(row, 6);
            refreshers.Add(() => reset.IsEnabled = model.CanControl && model.Value(key) is int value && value != 0);
            stack.Children.Add(row);
        }
        var effects = UI.Columns(1, -1);
        effects.Margin = new Thickness(0, 16, 0, 0);
        effects.Height = 44;
        UI.Text("Effects", 14, "Muted", FontWeights.Medium).In(effects, 0);
        UI.Button("About sound options", "info", SoundHelp, true).In(effects, 1);
        stack.Children.Add(effects);
        foreach (var (key, label, icon) in new[] { ("night", "Night mode", "effect-night"), ("surround", "Surround Enhance", "effect-surround"), ("dialogue", "Dialogue Enhance", "effect-dialogue"), ("dts", "DTS Virtual:X", "effect-dts") })
        {
            var row = UI.Columns(-1, 1, -1);
            row.Height = 44;
            new Glyph(icon, 22).In(row, 0);
            var text = UI.Text(label, 14);
            text.Margin = new Thickness(10, 0, 0, 0);
            text.In(row, 1);
            var toggle = MakeSwitch(label, key);
            switches.Add((toggle, key));
            toggle.In(row, 2);
            stack.Children.Add(row);
        }
        var profiles = UI.Button("AI Sonic profiles", "profile", Profiles);
        profiles.HorizontalContentAlignment = HorizontalAlignment.Stretch;
        profiles.Height = inDialog ? 63 : 60.390625;
        profiles.Margin = new Thickness(0, 16, 0, 0);
        profiles.Padding = new Thickness(12, 10, 12, 10);
        profiles.SetResourceReference(Button.BorderBrushProperty, "Border");
        var content = UI.Columns(-1, 1, -1);
        new Glyph("profile", 22).In(content, 0);
        var summary = UI.Text("Default", 12, "Muted");
        summary.Margin = new Thickness(0, 2, 0, 0);
        summary.LineHeight = inDialog ? 18 : 16.8;
        var profileTitle = UI.Text("AI Sonic profiles", 14);
        profileTitle.LineHeight = inDialog ? 21 : 19.6;
        var copy = UI.Stack(profileTitle, summary);
        copy.Margin = new Thickness(12, 0, 0, 0);
        copy.In(content, 1);
        new Glyph("chevron", 18).In(content, 2);
        profiles.Content = content;
        refreshers.Add(() => summary.Text = model.Value("profile") is int id ? id == 0 ? "Default" : "Profile " + id : "Connect to check");
        stack.Children.Add(profiles);
        return stack;
    }
    ReportSwitch MakeSwitch(string label, string key)
    {
        var toggle = new ReportSwitch { ToolTip = label };
        UI.Name(toggle, label);
        toggle.Click += async (_, _) => await model.Toggle(key);
        deviceControls.Add(toggle);
        return toggle;
    }
    UIElement RemoteSurface()
    {
        var panel = UI.Columns(-1, 1);
        if (!narrow)
        {
            panel.Width = Large ? 693.8 : 670;
            panel.HorizontalAlignment = HorizontalAlignment.Center;
            panel.ColumnDefinitions[1].Width = new GridLength(500);
        }
        var handset = new Canvas { Width = 170, Height = 457, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Top };
        var material = new LinearGradientBrush { MappingMode = BrushMappingMode.Absolute, StartPoint = new Point(0, 0), EndPoint = new Point(170, 0) };
        foreach (var (color, stop) in new[] { ("#353638", 0d), ("#242527", .3), ("#202123", .85), ("#333436", 1d) })
            material.GradientStops.Add(new GradientStop((Color)ColorConverter.ConvertFromString(color), stop));
        handset.Children.Add(new Border { Width = 170, Height = 457, CornerRadius = new CornerRadius(29, 29, 32, 32), Background = material, BorderBrush = new SolidColorBrush(Color.FromRgb(71, 73, 76)), BorderThickness = new Thickness(1), Effect = new System.Windows.Media.Effects.DropShadowEffect { BlurRadius = 12, Opacity = .33, ShadowDepth = 5, Direction = 315 } });
        Button Key(string name, string? icon, Action action, double x, double y, double width = 32, double height = 32, string? caption = null, string? color = null)
        {
            var b = DeviceButton(name, null, action);
            b.Style = (Style)Application.Current.Resources["HandsetKey"];
            b.Width = b.MinWidth = width;
            b.Height = b.MinHeight = height;
            if (icon != null)
                b.Content = new Glyph(icon, 16) { Ink = new SolidColorBrush(Color.FromRgb(215, 217, 220)) };
            else
            {
                var t = UI.Text(caption ?? name, 9);
                t.Foreground = new SolidColorBrush(Color.FromRgb(215, 217, 220));
                t.TextAlignment = TextAlignment.Center;
                b.Content = t;
            }
            if (color != null)
                b.Background = new SolidColorBrush((Color)ColorConverter.ConvertFromString(color));
            double left = x == 20 ? 21 : x == 118 ? 117 : x;
            if (width == 32 && height == 32)
            {
                var shadow = new Border { Width = width, Height = height, CornerRadius = new CornerRadius(16), Background = Brushes.Black, Opacity = .5, Effect = new System.Windows.Media.Effects.BlurEffect { Radius = 2 } };
                Canvas.SetLeft(shadow, left);
                Canvas.SetTop(shadow, y + 3);
                handset.Children.Add(shadow);
            }
            Canvas.SetLeft(b, left);
            Canvas.SetTop(b, y + 1);
            handset.Children.Add(b);
            return b;
        }
        var muteKey = Key("Mute or unmute", "mute", async () => await model.Toggle("mute"), 20, 24);
        refreshers.Add(() => muteKey.Background = new SolidColorBrush((Color)ColorConverter.ConvertFromString(model.Value("mute") == 1 ? "#51402f" : "#343638")));
        var powerKey = Key("Power", "power", async () => await model.Control(6), 118, 24, color: "#8b4045");
        powerKey.BorderBrush = new SolidColorBrush(Color.FromRgb(178, 98, 104));
        var bluetoothKey = Key("Bluetooth input", "bluetooth", async () => await model.Set("source", 5), 20, 69);
        refreshers.Add(() => bluetoothKey.Background = new SolidColorBrush((Color)ColorConverter.ConvertFromString(model.Value("source") == 5 ? "#51402f" : "#343638")));
        var brightness = Key("LED brightness unavailable in the verified protocol", "light", () => { }, 69, 69);
        brightness.IsEnabled = false;
        deviceControls.Remove(brightness);
        Key("Next input", "source", () => Cycle("source"), 118, 69);
        var pad = new Border { Width = 128, Height = 128, CornerRadius = new CornerRadius(64), Background = new SolidColorBrush(Color.FromRgb(51, 54, 56)), BorderBrush = new SolidColorBrush(Color.FromRgb(90, 94, 99)), BorderThickness = new Thickness(1) };
        Canvas.SetLeft(pad, 21);
        Canvas.SetTop(pad, 116);
        handset.Children.Add(pad);
        var up = Key("Increase " + adjust, "plus", () => Step(1), 63, 119, 44, 30);
        up.Background = Brushes.Transparent;
        up.BorderThickness = new Thickness(0);
        var down = Key("Decrease " + adjust, "minus", () => Step(-1), 63, 209, 44, 30);
        down.Background = Brushes.Transparent;
        down.BorderThickness = new Thickness(0);
        var prev = Key("Previous track", "previous", async () => await model.Control(7), 25, 158, 30, 42);
        prev.Background = Brushes.Transparent;
        prev.BorderThickness = new Thickness(0);
        prev.Content = new Glyph("previous", 14) { Ink = new SolidColorBrush(Color.FromRgb(215, 217, 220)) };
        var next = Key("Next track", "next", async () => await model.Control(8), 115, 158, 30, 42);
        next.Background = Brushes.Transparent;
        next.BorderThickness = new Thickness(0);
        next.Content = new Glyph("next", 14) { Ink = new SolidColorBrush(Color.FromRgb(215, 217, 220)) };
        var playback = Key("Play or pause", "play", async () => await model.Control(13), 63, 157, 44, 44, color: "#292d31");
        refreshers.Add(() => playback.Content = new Glyph(model.Value("playing") == 1 ? "pause" : "play", 14) { Ink = new SolidColorBrush(Color.FromRgb(215, 217, 220)) });
        var nightKey = Key("Night mode", null, async () => await model.Toggle("night"), 20, 256, caption: "Night");
        refreshers.Add(() => nightKey.Background = new SolidColorBrush((Color)ColorConverter.ConvertFromString(model.Value("night") == 1 ? "#51402f" : "#343638")));
        var voiceKey = Key("Dialogue Enhance", null, async () => await model.Toggle("dialogue"), 69, 256, caption: "Voice");
        refreshers.Add(() => voiceKey.Background = new SolidColorBrush((Color)ColorConverter.ConvertFromString(model.Value("dialogue") == 1 ? "#51402f" : "#343638")));
        var surroundKey = Key("Surround", null, async () => await model.Toggle("surround"), 118, 256, caption: "SURR");
        refreshers.Add(() => surroundKey.Background = new SolidColorBrush((Color)ColorConverter.ConvertFromString(model.Value("surround") == 1 ? "#51402f" : "#343638")));
        Key("Next saved AI Sonic profile", null, () => Cycle("profile"), 20, 301, caption: "AI\nSONIC");
        Key("Next sound mode", null, () => Cycle("eq"), 118, 301, caption: "Sound\nMode");
        var rocker = new Border { Width = 32, Height = 63, CornerRadius = new CornerRadius(16), Background = new SolidColorBrush(Color.FromRgb(52, 54, 56)), BorderBrush = new SolidColorBrush(Color.FromRgb(83, 86, 89)), BorderThickness = new Thickness(1) };
        Canvas.SetLeft(rocker, 69);
        Canvas.SetTop(rocker, 302);
        handset.Children.Add(rocker);
        foreach (var (key, y) in new[] { ("treble", 302), ("bass", 332) })
        {
            var b = Key("Adjust " + key, null, () => { adjust = adjust == key ? "volume" : key; Build(); }, 70, y, 30, 30, key == "bass" ? "Bass" : "Treble");
            b.Background = adjust == key ? new SolidColorBrush(Color.FromRgb(81, 64, 47)) : Brushes.Transparent;
            b.BorderThickness = new Thickness(0);
            deviceControls.Remove(b);
        }
        var brand = UI.Text("TCL", 14, "Muted", FontWeights.Bold);
        brand.Foreground = new SolidColorBrush(Color.FromRgb(143, 147, 151));
        brand.Width = 170;
        brand.TextAlignment = TextAlignment.Center;
        Canvas.SetTop(brand, 409.40625);
        handset.Children.Add(brand);
        if (Large)
            new Viewbox { Width = 193.8, Height = 520.98, Child = handset, VerticalAlignment = VerticalAlignment.Top }.In(panel, 0);
        else
            handset.In(panel, 0);
        var companion = UI.Stack();
        var remoteHeading = UI.Text("Remote", narrow ? 14 : 16, "Text", FontWeights.SemiBold);
        remoteHeading.Margin = new Thickness(0, 0, 0, narrow ? 4 : 11);
        companion.Children.Add(remoteHeading);
        var readouts = UI.Columns(1, 1);
        readouts.RowDefinitions.Add(new RowDefinition());
        readouts.RowDefinitions.Add(new RowDefinition());
        int index = 0;
        foreach (var (label, key, icon) in new[] { ("Input", "source", model.SourceIcon), ("Mode", "eq", model.ModeIcon), ("Volume", "volume", "volume"), ("Power", "power", "power") })
        {
            var value = UI.Text("--", narrow ? 13 : 14, "Text");
            value.FontFamily = new FontFamily("Bahnschrift");
            value.Margin = new Thickness(0, 2, 0, narrow ? 6 : 12);
            var glyph = new ContentControl { Content = new Glyph(icon, 18), Margin = new Thickness(0, 0, 4, 0), VerticalAlignment = VerticalAlignment.Center };
            UI.Stack(UI.Row(glyph, UI.Text(label, 12, "Muted")), value).In(readouts, index % 2, index / 2);
            index++;
            refreshers.Add(() =>
            {
                value.Text = key switch
                {
                    "source" => model.Connected ? model.SourceName : "--",
                    "eq" => model.ModeName,
                    "power" => model.Value(key) switch { 0 => "Standby", 1 => "Powered on", 2 => "Starting...", 3 => "Going to standby...", _ => "Unknown" },
                    _ => model.Value(key)?.ToString() is string v ? v + " / 100" + (model.Value("mute") == 1 ? " · Muted" : "") : "--"
                };
                if (key is "source" or "eq")
                    glyph.Content = new Glyph(key == "source" ? model.SourceIcon : model.ModeIcon, 18);
            });
        }
        var readoutBorder = new Border { Child = readouts, BorderThickness = new Thickness(0, 0, 0, 1), Padding = new Thickness(0, 0, 0, narrow ? 0 : 11.175) };
        readoutBorder.SetResourceReference(Border.BorderBrushProperty, "Border");
        companion.Children.Add(readoutBorder);
        AutomationProperties.SetAutomationId(readoutBorder, "remote-readouts");
        var adjustHeading = UI.Text("+ / − buttons adjust", 13, "Text", FontWeights.SemiBold);
        adjustHeading.Margin = new Thickness(0, narrow ? 6 : 9, 0, narrow ? 4 : 8);
        companion.Children.Add(adjustHeading);
        var choices = UI.Columns(1, 1, 1);
        int column = 0;
        AutomationProperties.SetAutomationId(choices, "adjust-choices");
        foreach (var key in new[] { "volume", "bass", "treble" })
        {
            var button = UI.Button(char.ToUpper(key[0]) + key[1..], null, () => { adjust = key; Build(); });
            var glyph = new Glyph(key == "volume" ? "volume" : "tone-" + key, 18);
            glyph.HorizontalAlignment = HorizontalAlignment.Center;
            var label = UI.Text(char.ToUpper(key[0]) + key[1..], narrow ? 12 : 14);
            label.HorizontalAlignment = HorizontalAlignment.Center;
            label.Margin = new Thickness(narrow ? 0 : 6, narrow ? 2 : 0, 0, 0);
            button.Content = narrow ? UI.Stack(glyph, label) : UI.Row(glyph, label);
            button.Padding = new Thickness(2, 4, 2, 4);
            button.Margin = new Thickness(key == "volume" ? 0 : 2, 0, key == "treble" ? 0 : 2, 0);
            button.SetResourceReference(Button.BorderBrushProperty, "Border");
            if (key == adjust)
                button.SetResourceReference(Button.BackgroundProperty, "Selected");
            button.In(choices, column++);
        }
        companion.Children.Add(choices);
        var adjustment = UI.Text("", narrow ? 12 : 13, "Muted");
        adjustment.Margin = new Thickness(0, 4, 0, 4);
        companion.Children.Add(adjustment);
        AutomationProperties.SetAutomationId(adjustment, "adjustment-value");
        refreshers.Add(() => adjustment.Text = char.ToUpper(adjust[0]) + adjust[1..] + " " + FormatValue(adjust, model.DisplayValue(adjust)));
        var choose = UI.Button("Choose input", "source", () => Dialog("Choose input", SourceChoices(true)));
        choose.HorizontalContentAlignment = HorizontalAlignment.Left;
        choose.Margin = new Thickness(0, narrow ? 6 : 8, 0, 0);
        choose.Padding = new Thickness(6);
        choose.SetResourceReference(Button.BorderBrushProperty, "Border");
        companion.Children.Add(choose);
        var profiles = UI.Button("AI Sonic profiles", "profile", Profiles);
        profiles.Padding = new Thickness(6);
        profiles.HorizontalContentAlignment = HorizontalAlignment.Left;
        profiles.Margin = new Thickness(0, narrow ? 6 : 8, 0, 0);
        profiles.SetResourceReference(Button.BorderBrushProperty, "Border");
        var profileText = UI.Text("Saved calibrations", 12, "Muted");
        if (!narrow)
            profileText.Margin = new Thickness(8, 0, 0, 0);
        profiles.Content = UI.Row(new Glyph("profile", 18) { Margin = new Thickness(0, 0, 6, 0) }, narrow ? UI.Stack(UI.Text("AI Sonic profiles", 13), profileText) : UI.Row(UI.Text("AI Sonic profiles", 14), profileText));
        companion.Children.Add(profiles);
        refreshers.Add(() => profileText.Text = model.Value("profile") is int id ? id == 0 ? "Default" : "Sonic " + id : "Saved calibrations");
        var dtsRow = UI.Columns(1, -1);
        dtsRow.Margin = new Thickness(0, narrow ? 4 : 8, 0, 0);
        UI.Row(new Glyph("effect-dts", 18) { Margin = new Thickness(0, 0, 6, 0) }, UI.Text("DTS Virtual:X", 13)).In(dtsRow, 0);
        var dts = MakeSwitch("DTS Virtual:X", "dts");
        switches.Add((dts, "dts"));
        dts.In(dtsRow, 1);
        companion.Children.Add(dtsRow);
        if (!narrow)
        {
            var note = UI.Text("Input and Sound Mode cycle choices. LED uses the physical remote.", 13, "Muted");
            var feedbackSpace = new Grid { Height = 47.5 };
            note.VerticalAlignment = VerticalAlignment.Bottom;
            feedbackSpace.Children.Add(note);
            companion.Children.Add(feedbackSpace);
        }
        var frame = UI.Surface(companion, 14, "Surface", new Thickness(narrow ? 8 : 20));
        frame.BorderThickness = new Thickness(1);
        frame.SetResourceReference(Border.BorderBrushProperty, "Border");
        frame.Margin = new Thickness(narrow ? 10 : 40, 0, 0, 0);
        frame.VerticalAlignment = VerticalAlignment.Top;
        frame.In(panel, 1);
        AutomationProperties.SetAutomationId(frame, "remote-panel");
        return panel;
    }

    async void Step(int direction)
    {
        if (adjust == "volume")
            await model.Control(direction > 0 ? 11 : 12);
        else if (model.DisplayValue(adjust) is int value)
            await model.Set(adjust, Math.Clamp(value + direction, -6, 6));
    }
    async void Cycle(string key)
    {
        int[] values = key == "source" ? [1, 2, 3, 4, 5] : key == "eq" ? [6, 3, 1, 2, 4, 5] : Enumerable.Range(0, 4).Where(model.ProfileAvailable).ToArray();
        if (values.Length == 0 || model.Value(key) is not int current)
            return;
        await model.Set(key, values[(Array.IndexOf(values, current) + 1) % values.Length]);
    }
    void Update()
    {
        if (!Dispatcher.CheckAccess())
        {
            Dispatcher.BeginInvoke(Update);
            return;
        }
        if (shell == null)
            return;
        updating = true;
        errorText.Text = model.Error;
        errorText.Visibility = string.IsNullOrEmpty(model.Error) ? Visibility.Collapsed : Visibility.Visible;
        Title = "TCL S55H - Soundbar control" + (model.Demo ? " (demo)" : model.Observe ? " (read only)" : "");
        bool realConnected = model.Connected && (!model.Demo || capture);
        var connectText = model.Demo && !capture ? "Connect" : model.Connected ? "Disconnect" : model.Status == "connecting" ? "Connecting..." : model.AutoReconnect && model.SavedId != null ? "Reconnect" : "Connect";
        var connectLabel = UI.Text(connectText, narrow ? 13 : 14);
        connectLabel.Measure(new Size(double.PositiveInfinity, double.PositiveInfinity));
        connectionGroup.Width = connectLabel.DesiredSize.Width + (narrow ? 64 : 86);
        connect.Content = UI.Row(new Glyph("bluetooth", narrow ? 20 : 22) { Margin = new Thickness(0, 0, narrow ? 4 : 8, 0) }, connectLabel);
        UI.Name(connect, connectText == "Connect" ? "Connect soundbar" : connectText);
        connect.ToolTip = null;
        connect.Uid = connectionArrow.Uid = realConnected ? "" : "AccentAction";
        connect.IsEnabled = !model.Observe && model.Status != "connecting";
        connect.SetResourceReference(Button.BackgroundProperty, realConnected ? "Bg" : "Accent");
        connect.SetResourceReference(Button.BorderBrushProperty, realConnected ? "Border" : "Accent");
        connectionArrow.SetResourceReference(Button.BackgroundProperty, realConnected ? "Bg" : "Accent");
        connectionArrow.BorderThickness = new Thickness(1);
        if (connectionArrow.Content is Glyph arrowGlyph)
            arrowGlyph.SetResourceReference(Glyph.InkProperty, realConnected ? "Muted" : "OnAccent");
        foreach (var child in ((StackPanel)connect.Content).Children.OfType<FrameworkElement>())
        {
            if (child is TextBlock t)
                t.SetResourceReference(TextBlock.ForegroundProperty, realConnected ? "Text" : "OnAccent");
            if (child is Glyph g)
                g.SetResourceReference(Glyph.InkProperty, realConnected ? "Text" : "OnAccent");
        }
        if (!Remote)
        {
            if (!dragging || !model.Connected)
                volumeText.Text = model.DisplayValue("volume")?.ToString() ?? "--";
            sourceText.Text = model.SourceName;
            modeText.Text = model.ModeName;
            AutomationProperties.SetHelpText(volumeText, model.IsPending("volume") ? "Waiting for soundbar report" : "");
            sourceGlyph.Content = new Glyph(model.SourceIcon, narrow ? 22 : 28);
            modeGlyph.Content = new Glyph(model.ModeIcon, 18) { Ink = Theme.Brush("Muted") };
            mutedGlyph.Content = model.Value("mute") == 1 ? new Glyph("mute", 14) { Ink = Theme.Brush("Accent") } : null;
        }
        foreach (var control in deviceControls)
            control.IsEnabled = model.CanControl;
        foreach (var control in deviceControls.OfType<Button>())
        {
            var name = AutomationProperties.GetName(control);
            if (name is "Previous track" or "Next track" or "Play or pause")
                control.IsEnabled = model.CanControl && model.Value("source") is 4 or 5;
            if (name is "Power" or "Soundbar power")
                control.IsEnabled = model.CanControl && model.Value("power") is not (2 or 3);
            if (name == "Increase " + adjust)
                control.IsEnabled = model.CanControl && model.Value(adjust) is int upper && upper < (adjust == "volume" ? 100 : 6);
            if (name == "Decrease " + adjust)
                control.IsEnabled = model.CanControl && model.Value(adjust) is int lower && lower > (adjust == "volume" ? 0 : -6);
        }
        foreach (var (button, key, value) in selections)
        {
            var selected = model.Value(key) == value;
            if (button is ReportedButton reported)
                reported.ReportPressed(selected);
            button.Uid = selected ? key == "source" ? "SelectedSource" : key == "eq" ? "SelectedMode" : "SelectedProfile" : "";
            button.SetResourceReference(Button.BackgroundProperty, key == "eq" ? "TransparentBrush" : selected && key != "source" ? "Selected" : "Surface");
            button.BorderThickness = key == "profile" ? new Thickness(1) : new Thickness(0);

            button.SetResourceReference(Button.BorderBrushProperty, key == "profile" ? selected ? "Text" : "ButtonBorder" : selected ? "Accent" : "Surface");
            AutomationProperties.SetHelpText(button, selected ? "Selected" : model.IsPending(key) ? "Waiting for soundbar" : "");
            foreach (var glyph in NativeChecks.Descendants(button).OfType<Glyph>())
                glyph.SetResourceReference(Glyph.InkProperty, key == "source" && selected ? "Accent" : key == "source" ? "Muted" : "Text");
            foreach (var text in NativeChecks.Descendants(button).OfType<TextBlock>())
                text.FontWeight = selected ? FontWeight.FromOpenTypeWeight(key == "source" ? 650 : 600) : FontWeights.Normal;
        }
        foreach (var (marker, buttons) in sourceMarkers)
            marker.Select(buttons.FirstOrDefault(x => x.value == model.Value("source")).button);
        modeMarker?.Select(selections.FirstOrDefault(x => x.key == "eq" && x.value == model.Value("eq")).button);
        foreach (var (slider, output, key) in sliders)
        {
            var v = model.DisplayValue(key);
            if (!dragging && !slider.IsMouseCaptureWithin)
                slider.Value = v ?? 0;
            if (!slider.IsMouseCaptureWithin)
                output.Text = FormatValue(key, v);
            slider.IsEnabled = model.CanControl && model.Value(key).HasValue;
            AutomationProperties.SetHelpText(slider, model.IsPending(key) ? "Waiting for soundbar report" : "");
        }
        foreach (var (button, key) in switches)
        {
            button.IsEnabled = model.CanControl && model.Value(key).HasValue;
            RenderSwitch(button, model.Value(key) == 1);
        }
        foreach (var refresh in refreshers)
            refresh();
        UpdatePlayback();
        updating = false;
    }
    static void RenderSwitch(Button button, bool on)
    {
        if (button is ReportSwitch toggle)
        {
            toggle.Report(on);
            return;
        }
        var track = new Grid { Width = 40, Height = 22 };
        var plate = UI.Surface(new Grid(), 11, on ? "Accent" : "Bg", new Thickness(0));
        plate.BorderThickness = new Thickness(1);
        plate.SetResourceReference(Border.BorderBrushProperty, on ? "Accent" : "Muted");
        track.Children.Add(plate);
        var dot = new System.Windows.Shapes.Ellipse { Width = 14, Height = 14, HorizontalAlignment = on ? HorizontalAlignment.Right : HorizontalAlignment.Left, Margin = new Thickness(4) };
        dot.SetResourceReference(System.Windows.Shapes.Shape.FillProperty, on ? "OnAccent" : "Muted");
        track.Children.Add(dot);
        button.Content = track;
        AutomationProperties.SetHelpText(button, on ? "On" : "Off");
    }
    async Task PollMedia()
    {
        while (!App.Exiting)
        {
            try
            {
                mediaState = model.Demo ? new MediaState("demo", "Spotify", "Night Drive", "Example artist", true, true, true, true, null) : await media.Snapshot();
                MediaReadSucceeded = true;
                RenderMedia();
            }
            catch (Exception e) when (e is not OutOfMemoryException) { MediaReadSucceeded = false; mediaState = null; RenderMedia(); }
            await Task.Delay(IsVisible ? 1200 : 3000);
        }
    }
    static string FormatValue(string key, int? value) => value is int number ? (key is "bass" or "treble" && number > 0 ? "+" : "") + number : "--";
    void RenderMedia()
    {
        if (Remote || mediaPanel == null)
            return;
        if (model.Demo && capture && settings.ShowNowPlaying)
            mediaState ??= new MediaState("demo", "Spotify", "Night Drive", "Example artist", true, true, true, true, null);
        if (model.Demo && !capture)
            mediaState = null;
        if (!settings.ShowNowPlaying)
            mediaState = null;
        var fingerprint = mediaState == null ? "empty" : mediaState.Id + mediaState.Title + mediaState.Artist + mediaState.Playing + mediaState.Previous + mediaState.PlayPause + mediaState.Next + mediaState.Artwork?.GetHashCode();
        if (fingerprint == mediaFingerprint)
            return;
        mediaFingerprint = fingerprint;
        mediaPanel.Children.Clear();
        if (mediaState == null)
        {
            UpdatePlayback();
            return;
        }
        var captured = mediaState;
        var grid = UI.Columns(-1, 1);
        grid.Height = 56;
        grid.Margin = new Thickness(0);
        UIElement art = captured.Artwork != null ? new Image { Source = captured.Artwork, Width = 44, Height = 44, Stretch = Stretch.UniformToFill, Clip = new RectangleGeometry(new Rect(0, 0, 44, 44), 5, 5) } : UI.Surface(new Glyph("mode-music", 24) { Ink = Theme.Brush("Muted") }, 5, "Inset", new Thickness(10));
        ((FrameworkElement)art).Margin = new Thickness(0, 1, 10, -1);
        art.In(grid, 0);
        var title = UI.Text(captured.Title, 14, "Text", FontWeights.SemiBold);
        title.LineHeight = 18;
        title.TextWrapping = TextWrapping.NoWrap;
        title.TextTrimming = TextTrimming.CharacterEllipsis;
        var artist = UI.Text(captured.Artist, 12, "Muted");
        artist.LineHeight = 17;
        artist.Visibility = string.IsNullOrEmpty(captured.Artist) ? Visibility.Collapsed : Visibility.Visible;
        artist.TextWrapping = TextWrapping.NoWrap;
        artist.TextTrimming = TextTrimming.CharacterEllipsis;
        var app = UI.Text(captured.App + " · On this PC", 11, "Muted");
        app.LineHeight = 14;
        UIElement provider = captured.App == "Spotify" ? new SpotifyMark() : new Glyph("mode-music", 12) { Ink = Theme.Brush("Muted") };
        ((FrameworkElement)provider).Margin = new Thickness(0, 0, 5, 0);
        var copy = UI.Stack(UI.Row(provider, app), title, artist);
        copy.VerticalAlignment = VerticalAlignment.Center;
        copy.Margin = new Thickness(0, 1, 0, -1);
        copy.In(grid, 1);
        var openPlayer = new Button
        {
            Content = grid,
            Padding = new Thickness(0),
            BorderThickness = new Thickness(0),
            HorizontalContentAlignment = HorizontalAlignment.Stretch,
            Height = 56,
            ToolTip = "Open " + captured.App
        };
        UI.Name(openPlayer, "Open " + captured.App);
        AutomationProperties.SetHelpText(openPlayer, "Open the app playing " + captured.Title + ".");
        openPlayer.Click += async (_, _) =>
        {
            if (model.Demo)
                return;
            openPlayer.IsEnabled = false;
            try
            {
                model.ClearError();
                await media.OpenApp(captured.Id);
            }
            catch (Exception e) { model.SetError(e.Message); }
            finally { openPlayer.IsEnabled = true; }
        };
        mediaPanel.Children.Add(openPlayer);
        UpdatePlayback();
    }
    async void Playback(string action)
    {
        var captured = mediaState;
        if (captured != null)
        {
            if (mediaBusy)
                return;
            if (model.Demo)
            {
                mediaState = captured with
                {
                    Playing = !captured.Playing
                };
                RenderMedia();
                return;
            }
            mediaBusy = true;
            UpdatePlayback();
            try
            {
                model.ClearError();
                await media.Command(captured.Id, action == "playPause" ? captured.Playing ? "pause" : "play" : action);
                mediaState = await media.Snapshot();
                RenderMedia();
            }
            catch (Exception e) { model.SetError(e.Message); }
            finally { mediaBusy = false; UpdatePlayback(); }
        }
        else
            await model.Control(action == "previous" ? 7 : action == "next" ? 8 : 13);
    }
    void UpdatePlayback()
    {
        if (Remote || quickPrevious == null || quickPlay == null || quickNext == null)
            return;
        var current = settings.ShowNowPlaying ? mediaState : null;
        foreach (var (b, action, allowed) in new[] { (quickPrevious, "previous", current?.Previous), (quickPlay, "play or pause", current?.PlayPause), (quickNext, "next", current?.Next) })
        {
            b.IsEnabled = current != null ? !mediaBusy && allowed == true : model.CanControl && model.Value("source") is 4 or 5;
            UI.Name(b, (current == null ? "Soundbar " : "PC ") + action);
            b.ToolTip = (current == null ? "Soundbar " : "PC ") + action;
        }
        quickPlay.Content = new Glyph((current?.Playing ?? (model.Value("playing") == 1)) ? "pause" : "play");
    }
    public void ChangeTheme(string mode)
    {
        settings.Theme = mode;
        settings.Save();
        Theme.Apply(mode);
        if (activeDialog == null)
            Build();
        else
        {
            foreach (var root in new Window[] { this }.Concat(OwnedWindows.Cast<Window>()))
                foreach (var rail in NativeChecks.Descendants(root).OfType<SliderRail>())
                    rail.InvalidateVisual();
            Update();
        }
        WindowHost.ApplyTitleTheme(this);
    }
    void Appearance()
    {
        var options = UI.Stack();
        var heading = UI.Text("Appearance", 13, "Muted", FontWeights.SemiBold);
        heading.Margin = new Thickness(10, 6, 10, 6);
        options.Children.Add(heading);
        foreach (var mode in new[] { "System", "Light", "Dark" })
        {
            var item = UI.Button(mode, null, () => { activePopup?.SetCurrentValue(Popup.IsOpenProperty, false); ChangeTheme(mode); });
            item.HorizontalContentAlignment = HorizontalAlignment.Stretch;
            item.Padding = new Thickness(10, 8, 10, 8);
            item.BorderThickness = new Thickness(0);
            var row = UI.Columns(-1, 1, -1);
            new Glyph(mode == "System" ? "tv" : mode == "Light" ? "light" : "effect-night", 22) { Margin = new Thickness(0, 0, 10, 0) }.In(row, 0);
            UI.Text(mode, 14).In(row, 1);
            if (settings.Theme == mode)
                new Glyph("check", 18).In(row, 2);
            item.Content = row;
            if (settings.Theme == mode)
                item.SetResourceReference(Button.BackgroundProperty, "Inset");
            options.Children.Add(item);
        }
        var anchor = NativeChecks.Descendants(this).OfType<Button>().First(x => AutomationProperties.GetName(x) == "Appearance");
        OpenPopover(options, anchor, 196, true, "Appearance");
    }
    void OpenPopover(UIElement content, FrameworkElement anchor, double width, bool above, string name)
    {
        if (suppressPopupAnchor == anchor)
        {
            suppressPopupAnchor = null;
            return;
        }
        if (activePopup?.IsOpen == true)
        {
            bool same = activePopup.PlacementTarget == anchor;
            activePopup.IsOpen = false;
            if (same)
                return;
        }
        var border = UI.Surface(content, 8, "Surface", new Thickness(name == "Appearance" ? 6 : 4));
        border.Width = width;
        border.BorderThickness = new Thickness(1);
        border.SetResourceReference(Border.BorderBrushProperty, "Border");
        UI.Name(border, name);
        activePopup = new Popup { Child = border, AllowsTransparency = true, StaysOpen = true, PlacementTarget = anchor, Placement = above ? PlacementMode.Top : PlacementMode.Bottom, HorizontalOffset = anchor.ActualWidth - width, VerticalOffset = above ? -8 : 8 };
        var popup = activePopup;
        border.PreviewKeyDown += (_, e) => { if (e.Key == Key.Escape) { popup.IsOpen = false; anchor.Focus(); e.Handled = true; } };
        popup.Opened += (_, _) => Dispatcher.BeginInvoke(() => { if (popup.IsOpen && !border.IsKeyboardFocusWithin) NativeChecks.Descendants(border).OfType<Button>().FirstOrDefault()?.Focus(); }, DispatcherPriority.Input);
        popup.IsOpen = true;
    }
    public void ToggleCompact()
    {
        if (!settings.Compact)
            settings.ExpandedBounds = new[] { Left, Top, ActualWidth, ActualHeight, WindowState == WindowState.Maximized ? 1d : 0d };
        settings.Compact = !settings.Compact;
        WindowState = WindowState.Normal;
        if (settings.Compact)
            WindowHost.Dock(this);
        else if (settings.ExpandedBounds is { Length: 5 } r)
        {
            Left = r[0];
            Top = r[1];
            Width = r[2];
            Height = r[3];
            if (r[4] == 1)
                WindowState = WindowState.Maximized;
        }
        else
            WindowHost.ExpandDefault(this);
        settings.Save();
        Build();
    }
}
