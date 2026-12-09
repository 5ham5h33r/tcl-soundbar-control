using System.Globalization;
using System.Reflection;
using System.Xml.Linq;
using System.Windows.Markup;
using Microsoft.Win32;

namespace Soundbar.Desktop;

internal static class Theme
{
    public static bool Dark
    {
        get; private set;
    }
    public static string Mode { get; private set; } = "System";
    public static SolidColorBrush Brush(string key) => (SolidColorBrush)Application.Current.Resources[key];
    public static void Apply(string mode)
    {
        Mode = mode;
        var setting = Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1);
        Dark = mode == "Dark" || (mode == "System" && Convert.ToInt32(setting) == 0);
        string[] keys = ["Bg", "Surface", "Inset", "Border", "Text", "Muted", "Accent", "Selected", "OnAccent", "Error", "Track"];
        string[] values = Dark ? ["#202020", "#2b2b2b", "#272727", "#404040", "#f5f5f5", "#c5c5c5", "#60cdff", "#3b3b3b", "#00354d", "#ffb4a5", "#808080"] : ["#f3f3f3", "#fbfbfb", "#f6f6f6", "#d7d7d7", "#1a1a1a", "#5f5f5f", "#0067c0", "#ffffff", "#ffffff", "#a4262c", "#8a8a8a"];
        for (var i = 0; i < keys.Length; i++)
            Application.Current.Resources[keys[i]] = new SolidColorBrush((Color)ColorConverter.ConvertFromString(values[i]));
        Application.Current.Resources["TransparentBrush"] = Brushes.Transparent;
        Application.Current.Resources["Hover"] = new SolidColorBrush((Color)ColorConverter.ConvertFromString(Dark ? "#353535" : "#eaeaea"));
        Application.Current.Resources["AccentHover"] = new SolidColorBrush((Color)ColorConverter.ConvertFromString(Dark ? "#55b8e6" : "#005eaf"));
        Application.Current.Resources["SwitchBorder"] = new SolidColorBrush((Color)ColorConverter.ConvertFromString(Dark ? "#a0a0a0" : "#767676"));
        Application.Current.Resources["SwitchThumb"] = new SolidColorBrush((Color)ColorConverter.ConvertFromString(Dark ? "#d6d6d6" : "#5f5f5f"));
        Application.Current.Resources["Readout"] = new SolidColorBrush((Color)ColorConverter.ConvertFromString(Dark ? "#202020" : "#f9f9f9"));
        Application.Current.Resources["ButtonBorder"] = new SolidColorBrush((Color)ColorConverter.ConvertFromString(Dark ? "#808080" : "#8a8a8a"));
        var buttonStyle = (Style)XamlReader.Parse("""
        <Style xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" TargetType="Button">
          <Setter Property="Foreground" Value="{DynamicResource Text}"/><Setter Property="Background" Value="Transparent"/>
          <Setter Property="BorderBrush" Value="Transparent"/><Setter Property="BorderThickness" Value="1"/>
          <Setter Property="Padding" Value="10,6"/><Setter Property="MinHeight" Value="44"/>
          <Setter Property="FontSize" Value="13"/><Setter Property="Cursor" Value="Hand"/>
          <Setter Property="HorizontalContentAlignment" Value="Center"/><Setter Property="VerticalContentAlignment" Value="Center"/>
          <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button">
            <Border x:Name="plate" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" CornerRadius="6" Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="{TemplateBinding BorderThickness}" Padding="{TemplateBinding Padding}">
              <ContentPresenter HorizontalAlignment="{TemplateBinding HorizontalContentAlignment}" VerticalAlignment="{TemplateBinding VerticalContentAlignment}"/>
            </Border>
            <ControlTemplate.Triggers>
              <Trigger Property="Tag" Value="SplitMain"><Setter TargetName="plate" Property="CornerRadius" Value="8,0,0,8"/></Trigger>
              <Trigger Property="Tag" Value="SplitArrow"><Setter TargetName="plate" Property="CornerRadius" Value="0,8,8,0"/></Trigger>
              <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="plate" Property="BorderBrush" Value="{DynamicResource Border}"/></Trigger>
              <Trigger Property="IsMouseOver" Value="True"><Setter TargetName="plate" Property="Background" Value="{DynamicResource Hover}"/></Trigger>
              <MultiTrigger><MultiTrigger.Conditions><Condition Property="IsMouseOver" Value="True"/><Condition Property="Uid" Value="AccentAction"/></MultiTrigger.Conditions><Setter TargetName="plate" Property="Background" Value="{DynamicResource AccentHover}"/><Setter TargetName="plate" Property="BorderBrush" Value="{DynamicResource Accent}"/></MultiTrigger>
              <Trigger Property="Uid" Value="SelectedSource"><Setter TargetName="plate" Property="Background" Value="Transparent"/></Trigger>
              <Trigger Property="Uid" Value="SelectedMode"><Setter TargetName="plate" Property="Background" Value="Transparent"/></Trigger>
              <Trigger Property="Uid" Value="SelectedProfile"><Setter TargetName="plate" Property="Background" Value="{DynamicResource Selected}"/></Trigger>
              <Trigger Property="IsPressed" Value="True"><Setter TargetName="plate" Property="Opacity" Value="0.7"/></Trigger>
              <Trigger Property="IsEnabled" Value="False"><Setter Property="Opacity" Value="0.55"/><Setter Property="Cursor" Value="Arrow"/></Trigger>
            </ControlTemplate.Triggers>
          </ControlTemplate></Setter.Value></Setter>
        </Style>
        """);
        var focus = (Style)XamlReader.Parse("""
        <Style xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" TargetType="Control"><Setter Property="Template"><Setter.Value><ControlTemplate><Border CornerRadius="6" BorderBrush="{DynamicResource Accent}" BorderThickness="2" Margin="-2"/></ControlTemplate></Setter.Value></Setter></Style>
        """);
        buttonStyle.Setters.Add(new Setter(Control.FocusVisualStyleProperty, focus));
        Application.Current.Resources[typeof(Button)] = buttonStyle;
        Application.Current.Resources[typeof(ToolTip)] = XamlReader.Parse("""
        <Style xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" TargetType="ToolTip"><Setter Property="Foreground" Value="{DynamicResource Text}"/><Setter Property="Background" Value="{DynamicResource Surface}"/><Setter Property="BorderBrush" Value="{DynamicResource Border}"/><Setter Property="Padding" Value="8,5"/><Setter Property="Template"><Setter.Value><ControlTemplate TargetType="ToolTip"><Border Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="1" CornerRadius="5" Padding="{TemplateBinding Padding}"><ContentPresenter/></Border></ControlTemplate></Setter.Value></Setter></Style>
        """);
        var switchStyle = new Style(typeof(Button), buttonStyle);
        switchStyle.Setters.Add(new Setter(Control.TemplateProperty, XamlReader.Parse("""
        <ControlTemplate xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" TargetType="Button"><Border Background="Transparent"><ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/></Border></ControlTemplate>
        """)));
        Application.Current.Resources["SwitchControl"] = switchStyle;
        var handsetStyle = (Style)XamlReader.Parse("""
        <Style xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" TargetType="Button">
          <Setter Property="Background" Value="#343638"/><Setter Property="BorderBrush" Value="#535659"/><Setter Property="BorderThickness" Value="1"/><Setter Property="Padding" Value="0"/><Setter Property="Cursor" Value="Hand"/>
          <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button"><Border x:Name="key" CornerRadius="32" Background="{TemplateBinding Background}" BorderBrush="{TemplateBinding BorderBrush}" BorderThickness="{TemplateBinding BorderThickness}"><ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/></Border>
            <ControlTemplate.Triggers><Trigger Property="IsMouseOver" Value="True"><Setter TargetName="key" Property="BorderBrush" Value="#8a8d90"/></Trigger><Trigger Property="IsPressed" Value="True"><Setter TargetName="key" Property="RenderTransform"><Setter.Value><TranslateTransform Y="1"/></Setter.Value></Setter><Setter TargetName="key" Property="Opacity" Value="0.7"/></Trigger><Trigger Property="IsEnabled" Value="False"><Setter Property="Opacity" Value="0.48"/></Trigger></ControlTemplate.Triggers>
          </ControlTemplate></Setter.Value></Setter>
        </Style>
        """);
        handsetStyle.Setters.Add(new Setter(Control.FocusVisualStyleProperty, focus));
        Application.Current.Resources["HandsetKey"] = handsetStyle;
        var stepStyle = (Style)XamlReader.Parse("""
        <Style xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" TargetType="Button"><Setter Property="Width" Value="44"/><Setter Property="Height" Value="44"/><Setter Property="Padding" Value="0"/><Setter Property="Background" Value="{DynamicResource Inset}"/><Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button"><Border CornerRadius="22" Background="{TemplateBinding Background}"><ContentPresenter HorizontalAlignment="Center" VerticalAlignment="Center"/></Border></ControlTemplate></Setter.Value></Setter></Style>
        """);
        stepStyle.BasedOn = buttonStyle;
        Application.Current.Resources["StepKey"] = stepStyle;
        foreach (var type in new[] { typeof(ContextMenu), typeof(MenuItem) })
        {
            var style = new Style(type);
            style.Setters.Add(new Setter(Control.BackgroundProperty, Brush("Surface")));
            style.Setters.Add(new Setter(Control.ForegroundProperty, Brush("Text")));
            Application.Current.Resources[type] = style;
        }
        Application.Current.Resources[typeof(CheckBox)] = XamlReader.Parse("""
        <Style xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" TargetType="CheckBox"><Setter Property="Foreground" Value="{DynamicResource Text}"/><Setter Property="MinHeight" Value="44"/><Setter Property="FontSize" Value="14"/><Setter Property="Template"><Setter.Value><ControlTemplate TargetType="CheckBox"><Grid Background="Transparent"><Grid.ColumnDefinitions><ColumnDefinition Width="26"/><ColumnDefinition Width="*"/></Grid.ColumnDefinitions><Border x:Name="box" Width="18" Height="18" CornerRadius="3" BorderThickness="1" BorderBrush="{DynamicResource Muted}" Background="Transparent"/><Path x:Name="check" Data="M4,9 L7,12 L14,5" Stroke="{DynamicResource OnAccent}" StrokeThickness="2" StrokeStartLineCap="Round" StrokeEndLineCap="Round" Visibility="Collapsed" Width="18" Height="18"/><ContentPresenter Grid.Column="1" Margin="10,0,0,0" VerticalAlignment="Center"/></Grid><ControlTemplate.Triggers><Trigger Property="IsChecked" Value="True"><Setter TargetName="box" Property="Background" Value="{DynamicResource Accent}"/><Setter TargetName="box" Property="BorderBrush" Value="{DynamicResource Accent}"/><Setter TargetName="check" Property="Visibility" Value="Visible"/></Trigger><Trigger Property="IsEnabled" Value="False"><Setter Property="Opacity" Value="0.55"/></Trigger></ControlTemplate.Triggers></ControlTemplate></Setter.Value></Setter></Style>
        """);
        Application.Current.Resources[typeof(ComboBox)] = XamlReader.Parse("""
        <Style xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" TargetType="ComboBox"><Setter Property="Foreground" Value="{DynamicResource Text}"/><Setter Property="Background" Value="{DynamicResource Bg}"/><Setter Property="Template"><Setter.Value><ControlTemplate TargetType="ComboBox"><Grid><ToggleButton IsChecked="{Binding IsDropDownOpen,Mode=TwoWay,RelativeSource={RelativeSource TemplatedParent}}" Focusable="False"><ToggleButton.Template><ControlTemplate><Border CornerRadius="6" BorderThickness="1" BorderBrush="{DynamicResource Muted}" Background="{DynamicResource Bg}"><Path Data="M0,0 L4,4 L8,0" Stroke="{DynamicResource Text}" StrokeThickness="1.5" HorizontalAlignment="Right" VerticalAlignment="Center" Margin="0,0,10,0"/></Border></ControlTemplate></ToggleButton.Template></ToggleButton><ContentPresenter Content="{TemplateBinding SelectionBoxItem}" Margin="10,0,28,0" VerticalAlignment="Center" IsHitTestVisible="False"/><Popup x:Name="PART_Popup" IsOpen="{TemplateBinding IsDropDownOpen}" Placement="Bottom" AllowsTransparency="True" Focusable="False"><Border Background="{DynamicResource Surface}" BorderBrush="{DynamicResource Border}" BorderThickness="1" Padding="4"><ScrollViewer><ItemsPresenter KeyboardNavigation.DirectionalNavigation="Contained"/></ScrollViewer></Border></Popup></Grid></ControlTemplate></Setter.Value></Setter></Style>
        """);
        var optionStyle = new Style(typeof(ComboBoxItem));
        optionStyle.Setters.Add(new Setter(Control.BackgroundProperty, Brush("Surface")));
        optionStyle.Setters.Add(new Setter(Control.ForegroundProperty, Brush("Text")));
        optionStyle.Setters.Add(new Setter(Control.PaddingProperty, new Thickness(10, 8, 10, 8)));
        Application.Current.Resources[typeof(ComboBoxItem)] = optionStyle;
        Application.Current.Resources[typeof(ScrollBar)] = XamlReader.Parse("""
        <Style xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" TargetType="ScrollBar"><Setter Property="Width" Value="12"/><Setter Property="MinWidth" Value="12"/><Setter Property="Template"><Setter.Value><ControlTemplate TargetType="ScrollBar"><Grid Background="Transparent"><Track x:Name="PART_Track" IsDirectionReversed="True" Orientation="Vertical"><Track.DecreaseRepeatButton><RepeatButton Command="ScrollBar.PageUpCommand"><RepeatButton.Template><ControlTemplate><Border Background="Transparent"/></ControlTemplate></RepeatButton.Template></RepeatButton></Track.DecreaseRepeatButton><Track.Thumb><Thumb MinHeight="20"><Thumb.Template><ControlTemplate><Border Margin="3,2" CornerRadius="3" Background="{DynamicResource Track}"/></ControlTemplate></Thumb.Template></Thumb></Track.Thumb><Track.IncreaseRepeatButton><RepeatButton Command="ScrollBar.PageDownCommand"><RepeatButton.Template><ControlTemplate><Border Background="Transparent"/></ControlTemplate></RepeatButton.Template></RepeatButton></Track.IncreaseRepeatButton></Track></Grid></ControlTemplate></Setter.Value></Setter></Style>
        """);
        Application.Current.Resources[typeof(ScrollViewer)] = XamlReader.Parse("""
        <Style xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" TargetType="ScrollViewer"><Setter Property="Template"><Setter.Value><ControlTemplate TargetType="ScrollViewer"><Grid Background="{TemplateBinding Background}"><ScrollContentPresenter x:Name="PART_ScrollContentPresenter" Content="{TemplateBinding Content}" ContentTemplate="{TemplateBinding ContentTemplate}" CanContentScroll="{TemplateBinding CanContentScroll}" Margin="{TemplateBinding Padding}"/><ScrollBar x:Name="PART_VerticalScrollBar" HorizontalAlignment="Right" Orientation="Vertical" Maximum="{TemplateBinding ScrollableHeight}" ViewportSize="{TemplateBinding ViewportHeight}" Value="{TemplateBinding VerticalOffset}" Visibility="{TemplateBinding ComputedVerticalScrollBarVisibility}" Opacity="0"/></Grid><ControlTemplate.Triggers><Trigger Property="IsMouseOver" Value="True"><Setter TargetName="PART_VerticalScrollBar" Property="Opacity" Value="1"/></Trigger></ControlTemplate.Triggers></ControlTemplate></Setter.Value></Setter></Style>
        """);
        Application.Current.Resources[typeof(Slider)] = XamlReader.Parse("""
        <Style xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" xmlns:local="clr-namespace:Soundbar.Desktop;assembly=TCL-Soundbar-Control" TargetType="Slider">
          <Setter Property="MinHeight" Value="40"/><Setter Property="Foreground" Value="{DynamicResource Accent}"/>
          <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Slider">
            <Grid Background="Transparent" VerticalAlignment="Center" Height="40">
              <local:SliderRail Value="{TemplateBinding Value}" Minimum="{TemplateBinding Minimum}" Maximum="{TemplateBinding Maximum}"/><Track x:Name="PART_Track" IsDirectionReversed="False">
                <Track.DecreaseRepeatButton><RepeatButton Command="Slider.DecreaseLarge" Focusable="False"><RepeatButton.Template><ControlTemplate><Border Height="40" Background="Transparent"/></ControlTemplate></RepeatButton.Template></RepeatButton></Track.DecreaseRepeatButton>
                <Track.Thumb><Thumb Width="20" Height="20"><Thumb.Template><ControlTemplate><Grid><Ellipse Fill="{DynamicResource Surface}" Stroke="{DynamicResource Accent}" StrokeThickness="1"/><Ellipse Fill="{DynamicResource Accent}" Margin="3"/></Grid></ControlTemplate></Thumb.Template></Thumb></Track.Thumb>
                <Track.IncreaseRepeatButton><RepeatButton Command="Slider.IncreaseLarge" Focusable="False"><RepeatButton.Template><ControlTemplate><Border Height="40" Background="Transparent"/></ControlTemplate></RepeatButton.Template></RepeatButton></Track.IncreaseRepeatButton>
              </Track>
            </Grid>
          </ControlTemplate></Setter.Value></Setter>
          <Style.Triggers><Trigger Property="IsEnabled" Value="False"><Setter Property="Opacity" Value="0.35"/></Trigger></Style.Triggers>
        </Style>
        """);
    }
}

// The same bundled Lucide outlines as the released interface, drawn by WPF.
internal sealed class Glyph : FrameworkElement
{
    static readonly Dictionary<string, XElement> icons = Load();
    public static readonly DependencyProperty InkProperty = DependencyProperty.Register(nameof(Ink), typeof(Brush), typeof(Glyph), new FrameworkPropertyMetadata(null, FrameworkPropertyMetadataOptions.AffectsRender));
    public Brush Ink
    {
        get => (Brush)GetValue(InkProperty); set => SetValue(InkProperty, value);
    }
    public string NameKey
    {
        get;
    }
    public Glyph(string key, double size = 22)
    {
        NameKey = key;
        Width = Height = size;
        SetResourceReference(InkProperty, "Text");
        Focusable = false;
        IsHitTestVisible = false;
    }
    static Dictionary<string, XElement> Load()
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("TCL_Soundbar_Control.Resources.icons.xml")
            ?? Assembly.GetExecutingAssembly().GetManifestResourceNames().Where(x => x.EndsWith("icons.xml")).Select(x => Assembly.GetExecutingAssembly().GetManifestResourceStream(x)!).First();
        return XDocument.Load(stream).Descendants().Where(x => x.Name.LocalName == "symbol").ToDictionary(x => x.Attribute("id")!.Value.Replace("i-", ""));
    }
    protected override void OnRender(DrawingContext dc)
    {
        if (!icons.TryGetValue(NameKey, out var symbol))
            return;
        var pen = new Pen(Ink, 1.8) { StartLineCap = PenLineCap.Round, EndLineCap = PenLineCap.Round, LineJoin = PenLineJoin.Round };
        dc.PushTransform(new ScaleTransform(ActualWidth / 24, ActualHeight / 24));
        foreach (var item in symbol.Elements())
        {
            double V(string n) => double.Parse(item.Attribute(n)?.Value ?? "0", CultureInfo.InvariantCulture);
            switch (item.Name.LocalName)
            {
                case "path":
                    dc.DrawGeometry(null, pen, Geometry.Parse(item.Attribute("d")!.Value));
                    break;
                case "circle":
                    dc.DrawEllipse(null, pen, new Point(V("cx"), V("cy")), V("r"), V("r"));
                    break;
                case "rect":
                    dc.DrawRoundedRectangle(null, pen, new Rect(V("x"), V("y"), V("width"), V("height")), V("rx"), V("rx"));
                    break;
                case "line":
                    dc.DrawLine(pen, new Point(V("x1"), V("y1")), new Point(V("x2"), V("y2")));
                    break;
                case "polyline":
                case "polygon":
                    dc.DrawGeometry(null, pen, Geometry.Parse("M" + item.Attribute("points")!.Value + (item.Name.LocalName == "polygon" ? "Z" : "")));
                    break;
            }
        }
        dc.Pop();
    }
}

internal static class UI
{
    public static TextBlock Text(string value, double size = 13, string color = "Text", FontWeight? weight = null)
    {
        var t = new TextBlock { Text = value, FontSize = size, LineHeight = size * 1.4, LineStackingStrategy = LineStackingStrategy.BlockLineHeight, FontWeight = weight ?? FontWeights.Normal, VerticalAlignment = VerticalAlignment.Center, TextWrapping = TextWrapping.Wrap };
        t.SetResourceReference(TextBlock.ForegroundProperty, color);
        return t;
    }
    public static TextBlock Tracked(string value, double size, double spacing, string color, FontWeight weight)
    {
        var t = new TrackingText { Text = value, FontSize = size, LetterSpacing = spacing, LineHeight = size * 1.4, LineStackingStrategy = LineStackingStrategy.BlockLineHeight, FontWeight = weight, VerticalAlignment = VerticalAlignment.Center, HorizontalAlignment = HorizontalAlignment.Left };
        t.SetResourceReference(TextBlock.ForegroundProperty, color);
        return t;
    }
    public static StackPanel Stack(params UIElement[] children)
    {
        var panel = new StackPanel();
        foreach (var c in children)
            panel.Children.Add(c);
        return panel;
    }
    public static StackPanel Row(params UIElement[] children)
    {
        var panel = Stack(children);
        panel.Orientation = Orientation.Horizontal;
        panel.VerticalAlignment = VerticalAlignment.Center;
        return panel;
    }
    public static Button Button(string label, string? icon, Action action, bool iconOnly = false)
    {
        var row = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center };
        if (icon != null)
            row.Children.Add(new Glyph(icon) { Margin = new Thickness(0, 0, iconOnly ? 0 : 7, 0) });
        if (!iconOnly)
            row.Children.Add(Text(label));
        var b = new Button { Content = row, ToolTip = label, MinWidth = iconOnly ? 44 : 0 };
        AutomationProperties.SetName(b, label);
        b.Click += (_, _) => action();
        return b;
    }
    public static Border Surface(UIElement content, double radius = 8, string color = "Surface", Thickness? padding = null)
    {
        var b = new Border { Child = content, CornerRadius = new CornerRadius(radius), Padding = padding ?? new Thickness(10) };
        b.SetResourceReference(Border.BackgroundProperty, color);
        return b;
    }
    public static Grid Columns(params double[] widths)
    {
        var grid = new Grid();
        foreach (var width in widths)
            grid.ColumnDefinitions.Add(new ColumnDefinition { Width = width < 0 ? GridLength.Auto : new GridLength(width, GridUnitType.Star) });
        return grid;
    }
    public static T In<T>(this T child, Grid parent, int column, int row = 0) where T : UIElement
    {
        Grid.SetColumn(child, column);
        Grid.SetRow(child, row);
        parent.Children.Add(child);
        return child;
    }
    public static void Name(DependencyObject target, string name) => AutomationProperties.SetName(target, name);
}
