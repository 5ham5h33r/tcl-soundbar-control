using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace Soundbar.Desktop;

// Activate the local player identified by Windows, never a URI from track metadata.
internal static class MediaAppLauncher
{
    public static void Open(string sourceId)
    {
        if (string.IsNullOrWhiteSpace(sourceId))
            throw new InvalidOperationException("Windows did not identify this player. Open it from the taskbar.");
        var window = FindWindow(sourceId);
        if (window != 0)
        {
            ShowWindowAsync(window, IsIconic(window) ? 9 : 5);
            if (SetForegroundWindow(window) || GetForegroundWindow() == window)
                return;
        }
        // Store apps can recreate their window when minimized to their own tray.
        if (sourceId.Contains('!'))
        {
            object? activation = null;
            try
            {
                activation = Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C"))!);
                Marshal.ThrowExceptionForHR(((IApplicationActivationManager)activation!).ActivateApplication(sourceId, null, 0, out _));
                return;
            }
            catch (COMException) { }
            finally { if (activation != null) Marshal.FinalReleaseComObject(activation); }
        }
        throw new InvalidOperationException("Couldn't bring the player forward. Open it from the taskbar.");
    }

    internal static nint FindWindow(string sourceId)
    {
        var ids = new HashSet<int>();
        using var own = Process.GetCurrentProcess();
        foreach (var process in Process.GetProcesses())
        {
            using (process)
            {
                try
                {
                    if (process.SessionId != own.SessionId)
                        continue;
                    bool match = MatchesDesktopProcess(sourceId, process.ProcessName);
                    if (!match && sourceId.Contains('!'))
                    {
                        uint length = 512;
                        var appId = new StringBuilder((int)length);
                        match = GetApplicationUserModelId(process.Handle, ref length, appId) == 0 && appId.ToString().Equals(sourceId, StringComparison.OrdinalIgnoreCase);
                    }
                    if (match)
                        ids.Add(process.Id);
                }
                catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException or NotSupportedException) { }
            }
        }
        var windows = new List<(nint handle, bool visible)>();
        EnumWindows((handle, _) =>
        {
            GetWindowThreadProcessId(handle, out var pid);
            if (ids.Contains((int)pid) && GetWindow(handle, 4) == 0 && GetWindowTextLength(handle) > 0)
                windows.Add((handle, IsWindowVisible(handle)));
            return true;
        }, 0);
        return windows.OrderByDescending(x => x.visible).Select(x => x.handle).FirstOrDefault();
    }

    internal static bool MatchesDesktopProcess(string sourceId, string processName)
    {
        // Packaged apps must match their full identity, even when their name is familiar.
        if (sourceId.Contains('!'))
            return false;
        if (sourceId.Equals(processName + ".exe", StringComparison.OrdinalIgnoreCase) || sourceId.Equals(processName, StringComparison.OrdinalIgnoreCase))
            return true;
        // Browsers use registered, sometimes profile-qualified, media application IDs.
        foreach (var (prefix, name) in new[] { ("Chrome.", "chrome"), ("MSEdge.", "msedge"), ("Firefox-", "firefox") })
            if (sourceId.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) && processName.Equals(name, StringComparison.OrdinalIgnoreCase))
                return true;
        return false;
    }

    delegate bool WindowVisitor(nint window, nint parameter);
    [DllImport("user32.dll")] static extern bool EnumWindows(WindowVisitor visitor, nint parameter);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(nint window, out uint processId);
    [DllImport("user32.dll")] static extern nint GetWindow(nint window, uint command);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextLength(nint window);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(nint window);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(nint window, int command);
    [DllImport("user32.dll")] static extern bool IsIconic(nint window);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(nint window);
    [DllImport("user32.dll")] static extern nint GetForegroundWindow();
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern int GetApplicationUserModelId(nint process, ref uint length, StringBuilder appId);

    [ComImport, Guid("2E941141-7F97-4756-BA1D-9DECDE894A3D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IApplicationActivationManager
    {
        [PreserveSig] int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)] string appUserModelId, [MarshalAs(UnmanagedType.LPWStr)] string? arguments, uint options, out uint processId);
    }
}
