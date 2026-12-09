using System.Runtime.InteropServices;
using System.Windows.Interop;
using Microsoft.Win32;

namespace Soundbar.Desktop;

internal sealed class DesktopSettings
{
    public string Theme { get; set; } = "System";
    public string View { get; set; } = "Controls";
    public bool Compact { get; set; } = true;
    public bool AlwaysOnTop
    {
        get; set;
    }
    public bool ShowNowPlaying { get; set; } = true;
    public double[]? ExpandedBounds
    {
        get; set;
    }
    [System.Text.Json.Serialization.JsonIgnore] public bool Persist { get; set; } = true;
    // Retain the native app's historical settings directory and IPC identity across upgrades.
    public static string DirectoryPath => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TCLSoundbarControl-WpfPreview");
    public static DesktopSettings Load()
    {
        try
        {
            return JsonSerializer.Deserialize<DesktopSettings>(File.ReadAllText(Path.Combine(DirectoryPath, "window.json"))) ?? new();
        }
        catch (Exception e) when (e is IOException or JsonException) { return new(); }
    }
    public void Save()
    {
        if (!Persist)
            return;
        Directory.CreateDirectory(DirectoryPath);
        var path = Path.Combine(DirectoryPath, "window.json");
        var temporary = path + ".tmp";
        File.WriteAllText(temporary, JsonSerializer.Serialize(this));
        File.Move(temporary, path, true);
    }
}

internal static class WindowHost
{
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    const string StartupName = "TCLSoundbarControl";
    [StructLayout(LayoutKind.Sequential)]
    struct RECT
    {
        public int Left, Top, Right, Bottom;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct MONITORINFO
    {
        public int Size; public RECT Monitor, Work; public uint Flags;
    }
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr monitor, ref MONITORINFO info);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int w, int h, uint flags);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd, int command);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    internal static bool NativeVisible(Window window) => IsWindowVisible(new WindowInteropHelper(window).Handle);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, System.Text.StringBuilder text, int count);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);
    public static void ApplyTitleTheme(Window window)
    {
        var handle = new WindowInteropHelper(window).Handle;
        if (handle == IntPtr.Zero)
            return;
        int dark = Theme.Dark ? 1 : 0;
        DwmSetWindowAttribute(handle, 20, ref dark, sizeof(int));
    }
    public static void Dock(Window window)
    {
        var handle = new WindowInteropHelper(window).EnsureHandle();
        var monitor = MonitorFromWindow(handle, 2);
        var info = new MONITORINFO { Size = Marshal.SizeOf<MONITORINFO>() };
        if (!GetMonitorInfo(monitor, ref info))
            return;
        double scale = Math.Max(96, GetDpiForWindow(handle)) / 96d;
        int margin = (int)Math.Round(4 * scale);
        int width = Math.Min((int)Math.Round(410.5 * scale), info.Work.Right - info.Work.Left - margin * 2);
        int height = Math.Min((int)Math.Round(664 * scale), info.Work.Bottom - info.Work.Top - margin * 2);
        SetWindowPos(handle, IntPtr.Zero, info.Work.Right - width - margin, info.Work.Bottom - height - margin, width, height, 0x0014);
    }
    public static void ExpandDefault(Window window)
    {
        var handle = new WindowInteropHelper(window).EnsureHandle();
        var info = new MONITORINFO { Size = Marshal.SizeOf<MONITORINFO>() };
        if (!GetMonitorInfo(MonitorFromWindow(handle, 2), ref info))
            return;
        double scale = Math.Max(96, GetDpiForWindow(handle)) / 96d;
        int margin = (int)Math.Round(12 * scale), workWidth = info.Work.Right - info.Work.Left, workHeight = info.Work.Bottom - info.Work.Top;
        int width = Math.Min((int)Math.Round(1100 * scale), workWidth - 2 * margin), height = Math.Min((int)Math.Round(760 * scale), workHeight - 2 * margin);
        SetWindowPos(handle, IntPtr.Zero, info.Work.Left + (workWidth - width) / 2, info.Work.Top + (workHeight - height) / 2, width, height, 0x0014);
    }
    public static bool Foreground(MainWindow window)
    {
        var foreground = GetForegroundWindow();
        if (window.IsActive || foreground == new WindowInteropHelper(window).Handle)
            return true;
        var name = new System.Text.StringBuilder(128);
        GetClassName(foreground, name, name.Capacity);
        return (name.ToString() is "Shell_TrayWnd" or "Shell_SecondaryTrayWnd" or "NotifyIconOverflowWindow" or "TopLevelWindowForOverflowXamlIsland") && window.RecentlyActive;
    }
    public static void Toggle(MainWindow window, bool? activeAtPress = null)
    {
        if (window.IsVisible && (activeAtPress ?? Foreground(window)))
        {
            window.Hide();
            return;
        }
        Show(window);
    }
    public static void Show(MainWindow window)
    {
        if (window.Compact || window.WindowState == WindowState.Minimized)
            window.WindowState = window.Compact ? WindowState.Normal : window.RestoreState;
        if (window.Compact)
            Dock(window);
        window.Show();
        // A hidden STARTUPINFO can suppress the first native ShowWindow call.
        // Reassert visibility after WPF has updated its managed Visibility state.
        var handle = new WindowInteropHelper(window).Handle;
        ShowWindow(handle, IsIconic(handle) ? 9 : 5);
        if (window.Compact)
            Dock(window);
        window.Activate();
        SetForegroundWindow(new WindowInteropHelper(window).Handle);
    }
    public static void MigrateStartup()
    {
        using var key = Registry.CurrentUser.OpenSubKey(RunKey, true);
        if (key == null)
            return;
        var plan = PlanStartupMigration(key.GetValue(StartupName), key.GetValue("TCLSoundbarWpfPreview"), Environment.ProcessPath!);
        if (plan.command != null)
            key.SetValue(StartupName, plan.command);
        if (plan.removePreview)
            key.DeleteValue("TCLSoundbarWpfPreview", false);
    }
    internal static (string? command, bool removePreview) PlanStartupMigration(object? current, object? preview, string executablePath)
    {
        bool IsOurEntry(object? value)
        {
            if (value is not string entry)
                return false;
            var quoted = System.Text.RegularExpressions.Regex.Match(entry, "^\"([^\"]+)\"");
            var executable = quoted.Success ? quoted.Groups[1].Value : entry;
            return new[] { "TCL-Soundbar-Control.exe", "TCL-Soundbar-WPF-Preview.exe" }.Contains(Path.GetFileName(executable), StringComparer.OrdinalIgnoreCase);
        }
        bool migrate = IsOurEntry(current) || (current == null && IsOurEntry(preview));
        return (migrate ? "\"" + executablePath + "\" --start-hidden" : null, IsOurEntry(preview));
    }
    public static bool StartupEnabled
    {
        get
        {
            using var key = Registry.CurrentUser.OpenSubKey(RunKey);
            return key?.GetValue(StartupName) is string;
        }
    }
    public static void SetStartup(bool enabled)
    {
        using var key = Registry.CurrentUser.CreateSubKey(RunKey);
        if (enabled)
            key.SetValue(StartupName, "\"" + Environment.ProcessPath + "\" --start-hidden");
        else
            key.DeleteValue(StartupName, false);
    }
}
