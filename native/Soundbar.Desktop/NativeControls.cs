using System.Windows.Automation.Peers;
using System.Windows.Automation.Provider;
using System.Windows.Media.Animation;

namespace Soundbar.Desktop;

internal sealed class ReportedButton : Button
{
    public bool Pressed
    {
        get; private set;
    }
    public void ReportPressed(bool value)
    {
        bool previous = Pressed;
        Pressed = value;
        if (previous != value && UIElementAutomationPeer.FromElement(this) is ReportedPeer peer)
            peer.RaisePropertyChangedEvent(TogglePatternIdentifiers.ToggleStateProperty, previous ? ToggleState.On : ToggleState.Off, value ? ToggleState.On : ToggleState.Off);
    }
    protected override AutomationPeer OnCreateAutomationPeer() => new ReportedPeer(this);
    sealed class ReportedPeer(ReportedButton owner) : ButtonAutomationPeer(owner), IToggleProvider
    {
        public ToggleState ToggleState => owner.Pressed ? ToggleState.On : ToggleState.Off;
        public void Toggle() => owner.Dispatcher.Invoke(() => { if (!owner.IsEnabled) throw new ElementNotEnabledException(); owner.RaiseEvent(new RoutedEventArgs(ClickEvent)); });
        public override object? GetPattern(PatternInterface pattern) => pattern == PatternInterface.Toggle ? this : base.GetPattern(pattern);
    }
}

internal sealed class AudioSlider : Slider
{
    public Action<int>? CommitAutomationValue
    {
        get; set;
    }
    public AudioSlider()
    {
        Style = (Style)Application.Current.Resources[typeof(Slider)];
    }
    protected override AutomationPeer OnCreateAutomationPeer() => new AudioSliderPeer(this);
    sealed class AudioSliderPeer(AudioSlider owner) : SliderAutomationPeer(owner), IRangeValueProvider
    {
        public bool IsReadOnly => !owner.IsEnabled;
        public double LargeChange => owner.LargeChange;
        public double SmallChange => owner.SmallChange;
        public double Maximum => owner.Maximum;
        public double Minimum => owner.Minimum;
        public double Value => owner.Value;
        public void SetValue(double value) => owner.Dispatcher.Invoke(() => { if (!owner.IsEnabled) throw new ElementNotEnabledException(); if (!double.IsFinite(value) || value < Minimum || value > Maximum) throw new ArgumentOutOfRangeException(nameof(value)); owner.Value = Math.Round(value); owner.CommitAutomationValue?.Invoke((int)owner.Value); });
        public override object? GetPattern(PatternInterface pattern) => pattern == PatternInterface.RangeValue ? this : base.GetPattern(pattern);
    }
}

internal sealed class SpotifyMark : FrameworkElement
{
    public SpotifyMark()
    {
        Width = Height = 12;
    }
    protected override void OnRender(DrawingContext dc)
    {
        dc.PushTransform(new ScaleTransform(.5, .5));
        dc.DrawEllipse(new SolidColorBrush(Color.FromRgb(29, 185, 84)), null, new Point(12, 12), 12, 12);
        var pen = new Pen(new SolidColorBrush(Color.FromRgb(18, 18, 18)), 1.7) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round };
        dc.DrawGeometry(null, pen, Geometry.Parse("M5 9 C9 7.5 14 8 18 10 M6 12 C9 11 13 11 17 13 M7 15 C10 14.2 13 14.5 16 16"));
        dc.Pop();
    }
}

internal sealed class TrackingText : TextBlock
{
    double spacing;
    public double LetterSpacing
    {
        get => spacing; set
        {
            spacing = value;
            UpdateSpacing();
        }
    }
    static TrackingText()
    {
        foreach (var property in new[] { TextProperty, FontSizeProperty, FontFamilyProperty, FontWeightProperty, FontStyleProperty, FontStretchProperty })
            property.OverrideMetadata(typeof(TrackingText), new FrameworkPropertyMetadata { PropertyChangedCallback = (d, _) => ((TrackingText)d).UpdateSpacing() });
    }
    void UpdateSpacing()
    {
        if (string.IsNullOrEmpty(Text))
        {
            TextEffects = null;
            Width = 0;
            return;
        }
        var probe = new TextBlock { Text = Text, FontFamily = FontFamily, FontSize = FontSize, FontWeight = FontWeight, FontStyle = FontStyle, FontStretch = FontStretch };
        System.Windows.Documents.Typography.SetNumeralAlignment(probe, System.Windows.Documents.Typography.GetNumeralAlignment(this));
        probe.Measure(new Size(double.PositiveInfinity, double.PositiveInfinity));
        Width = Math.Max(0, probe.DesiredSize.Width + spacing * Text.Length);
        var effects = new TextEffectCollection();
        for (int i = 0; i < Text.Length; i++)
            effects.Add(new TextEffect { PositionStart = i, PositionCount = 1, Transform = new TranslateTransform(spacing * i, 0) });
        TextEffects = effects;
    }
}
public sealed class SliderRail : FrameworkElement
{
    public static readonly DependencyProperty ValueProperty = DependencyProperty.Register(nameof(Value), typeof(double), typeof(SliderRail), new FrameworkPropertyMetadata(0d, FrameworkPropertyMetadataOptions.AffectsRender));
    public static readonly DependencyProperty MinimumProperty = DependencyProperty.Register(nameof(Minimum), typeof(double), typeof(SliderRail), new FrameworkPropertyMetadata(0d, FrameworkPropertyMetadataOptions.AffectsRender));
    public static readonly DependencyProperty MaximumProperty = DependencyProperty.Register(nameof(Maximum), typeof(double), typeof(SliderRail), new FrameworkPropertyMetadata(100d, FrameworkPropertyMetadataOptions.AffectsRender));
    public double Value
    {
        get => (double)GetValue(ValueProperty); set => SetValue(ValueProperty, value);
    }
    public double Minimum
    {
        get => (double)GetValue(MinimumProperty); set => SetValue(MinimumProperty, value);
    }
    public double Maximum
    {
        get => (double)GetValue(MaximumProperty); set => SetValue(MaximumProperty, value);
    }
    protected override void OnRender(DrawingContext dc)
    {
        double left = 10, right = Math.Max(left, ActualWidth - 10), middle = ActualHeight / 2;
        var track = new Pen(Theme.Brush("Track"), 5) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round };
        dc.DrawLine(track, new Point(2.5, middle), new Point(Math.Max(2.5, ActualWidth - 2.5), middle));
        double Position(double v) => left + Math.Clamp((v - Minimum) / Math.Max(1, Maximum - Minimum), 0, 1) * (right - left);
        var start = Minimum < 0 ? Position(0) : 2.5;
        var end = Math.Clamp((Value - Minimum) / Math.Max(1, Maximum - Minimum) * ActualWidth, 2.5, Math.Max(2.5, ActualWidth - 2.5));
        if (Math.Abs(start - end) > .01)
            dc.DrawLine(new Pen(Theme.Brush("Accent"), 5) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round }, new Point(start, middle), new Point(end, middle));
        if (Minimum < 0)
            dc.DrawLine(new Pen(Theme.Brush("Muted"), 1), new Point(Position(0), middle - 6), new Point(Position(0), middle + 6));
    }
}

internal sealed class ReportSwitch : Button
{
    readonly SwitchFace face = new();
    public bool IsOn
    {
        get; private set;
    }
    public ReportSwitch()
    {
        Style = (Style)Application.Current.Resources["SwitchControl"];
        Content = face;
        Width = MinWidth = 44;
        Height = MinHeight = 44;
        Padding = new Thickness(0);
        MouseEnter += (_, _) => { if (IsEnabled) face.Hover(true); };
        MouseLeave += (_, _) => face.Hover(false);
    }
    public void Report(bool on)
    {
        bool previous = IsOn;
        IsOn = on;
        face.Update(on);
        if (previous != on && UIElementAutomationPeer.FromElement(this) is SwitchPeer peer)
            peer.RaisePropertyChangedEvent(TogglePatternIdentifiers.ToggleStateProperty, previous ? ToggleState.On : ToggleState.Off, on ? ToggleState.On : ToggleState.Off);
    }
    protected override AutomationPeer OnCreateAutomationPeer() => new SwitchPeer(this);
    sealed class SwitchPeer(ReportSwitch owner) : ButtonAutomationPeer(owner), IToggleProvider
    {
        public ToggleState ToggleState => owner.IsOn ? ToggleState.On : ToggleState.Off;
        public void Toggle() => owner.Dispatcher.Invoke(() => { if (!owner.IsEnabled) throw new ElementNotEnabledException(); owner.RaiseEvent(new RoutedEventArgs(ClickEvent)); });
        public override object? GetPattern(PatternInterface pattern) => pattern == PatternInterface.Toggle ? this : base.GetPattern(pattern);
        protected override string GetClassNameCore() => "ToggleSwitch";
    }
}

internal sealed class SwitchFace : Grid
{
    readonly Border plate;
    readonly System.Windows.Shapes.Ellipse dot;
    readonly TranslateTransform movement = new();
    bool? state;
    public SwitchFace()
    {
        Width = 42;
        Height = 24;
        IsHitTestVisible = false;
        RenderTransform = new TranslateTransform(1, 1);
        plate = UI.Surface(new Grid(), 11, "Bg", new Thickness(0));
        plate.BorderThickness = new Thickness(1);
        Children.Add(plate);
        dot = new System.Windows.Shapes.Ellipse { Width = 14, Height = 14, HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Top, Margin = new Thickness(4), RenderTransform = movement };
        Children.Add(dot);
    }
    public void Update(bool on)
    {
        if (state == on)
            return;
        plate.SetResourceReference(Border.BackgroundProperty, on ? "Accent" : "TransparentBrush");
        plate.SetResourceReference(Border.BorderBrushProperty, on ? "Accent" : "SwitchBorder");
        dot.SetResourceReference(System.Windows.Shapes.Shape.FillProperty, on ? "OnAccent" : "SwitchThumb");
        double x = on ? 18 : 0;
        if (state.HasValue && SystemParameters.ClientAreaAnimation)
            movement.BeginAnimation(TranslateTransform.XProperty, new DoubleAnimation(x, TimeSpan.FromMilliseconds(140)));
        else
            movement.X = x;
        state = on;
    }
    public void Hover(bool hover) => plate.SetResourceReference(Border.BorderBrushProperty, hover ? "Text" : state == true ? "Accent" : "SwitchBorder");
}

internal sealed class SelectionMarker
{
    readonly Canvas canvas = new() { IsHitTestVisible = false };
    readonly Border plate = UI.Surface(new Grid(), 6, "Selected", new Thickness(0));
    readonly TranslateTransform movement = new();
    readonly FrameworkElement container;
    readonly bool underline;
    bool positioned;
    FrameworkElement? selected;
    Rect? lastBounds;
    public SelectionMarker(Grid container, int columns, int rows = 1, bool underline = false)
    {
        this.container = container;
        this.underline = underline;
        if (underline)
        {
            plate.CornerRadius = new CornerRadius(1);
            plate.SetResourceReference(Border.BackgroundProperty, "Text");
            Panel.SetZIndex(canvas, 1);
            AutomationProperties.SetAutomationId(plate, "input-selection-marker");
        }
        plate.RenderTransform = movement;
        canvas.Children.Add(plate);
        Grid.SetColumnSpan(canvas, columns);
        Grid.SetRowSpan(canvas, rows);
        container.Children.Insert(0, canvas);
        container.SizeChanged += (_, _) => Select(selected);
    }
    public void Select(FrameworkElement? target)
    {
        selected = target;
        if (target == null)
        {
            plate.Visibility = Visibility.Collapsed;
            return;
        }
        container.Dispatcher.BeginInvoke(() =>
        {
            if (selected != target || !target.IsVisible)
                return;
            var p = target.TranslatePoint(new Point(), canvas);
            plate.Visibility = Visibility.Visible;
            if (underline)
                p = new Point(p.X + (target.ActualWidth - 44) / 2, p.Y + target.ActualHeight - 2);
            var bounds = new Rect(p.X, p.Y, underline ? 44 : target.ActualWidth, underline ? 2 : target.ActualHeight);
            if (lastBounds == bounds)
                return;
            lastBounds = bounds;
            plate.Width = bounds.Width;
            plate.Height = bounds.Height;
            if (positioned && SystemParameters.ClientAreaAnimation)
            {
                movement.BeginAnimation(TranslateTransform.XProperty, Slide(movement.X, p.X));
                movement.BeginAnimation(TranslateTransform.YProperty, Slide(movement.Y, p.Y));
            }
            else
            {
                movement.BeginAnimation(TranslateTransform.XProperty, null);
                movement.BeginAnimation(TranslateTransform.YProperty, null);
                movement.X = p.X;
                movement.Y = p.Y;
            }
            positioned = true;
        }, DispatcherPriority.Loaded);
    }
    static DoubleAnimationUsingKeyFrames Slide(double start, double value)
    {
        var animation = new DoubleAnimationUsingKeyFrames();
        animation.KeyFrames.Add(new LinearDoubleKeyFrame(start, KeyTime.FromTimeSpan(TimeSpan.Zero)));
        animation.KeyFrames.Add(new SplineDoubleKeyFrame(value, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(200)), new KeySpline(.2, 0, 0, 1)));
        return animation;
    }
}
