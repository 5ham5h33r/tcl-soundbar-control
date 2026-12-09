# Native Windows app

Soundbar Control 1.1 runs as a native WPF application on Windows 10/11 x64. Chrome, Edge, WebView, Python, Node, and a separate .NET installation are not required. Download `TCL-Soundbar-Control.exe` from the latest stable release and run it.

## Window and tray

Controls and Remote share one Bluetooth session. Light, Dark, and System appearance are remembered. Compact docks a 410.5 x 664 DIP outer window 4 DIP above the current monitor's taskbar work area; Windows display scaling applies. Expand restores the previous window placement. Shorter displays keep scrolling available rather than clipping controls.

X and Minimize hide the window. One tray click hides a foreground window or brings a hidden/covered window forward. The tray menu has Open, Always on top, Run at Windows startup, and Exit. Only Exit ends the control session. A second launch opens the existing instance.

Click the artwork, title, artist, app name, or remaining space in Now Playing to bring the observed media player forward. For browser playback, this opens a browser window rather than selecting a specific media tab. Playback controls remain separate. Changed media sessions cannot open or control an unrelated player.

## Connection and preferences

Connect reuses the saved soundbar, restoring its Windows device record or refreshing discovery once if the Windows cache is cold. Its narrow arrow opens Select soundbar for recovery. Automatic reconnect remains opt-in in Device & connection details. Bluetooth audio pairing and the soundbar's BLE control session are separate; working audio does not prove that the control service is reachable.

The app retains the native preview's historical local settings directory, `%LOCALAPPDATA%\TCLSoundbarControl-WpfPreview`, so existing device choices, appearance, and window preferences survive the stable upgrade. That directory name is retained for compatibility. The earlier browser app remains available in previous releases.

When upgrading from an older controller, choose Exit from its tray first. The optional local install script copies the tested native build into the current user's Programs folder, updates Desktop/Start menu shortcuts, and preserves the existing startup opt-in:

```powershell
.\desktop\install-native.ps1
```

Future native updates can close a running instance cleanly with `TCL-Soundbar-Control.exe --exit`. No administrator access is needed. The EXE is unsigned.

## Development and verification

```powershell
.\desktop\build-native.ps1
npm run check
```

Building requires the .NET 10 SDK. The build publishes `dist/native/TCL-Soundbar-Control.exe`, SHA-256 sums, notices, and the native verification report. The Windows release workflow publishes that tested artifact only after its Windows checks and the complete browser regression suite pass.

The 152 native checks cover reported input selection and its animation, real hover contrast in both themes, keyboard/automation patterns, stale media targeting, modal ownership, tone resets, source/profile availability, tray/X/minimize behavior, and scroll-free Controls/Remote layouts at 398 x 629, 380 x 640, and 1100 x 720 client DIPs. They include 59 protocol vectors and use simulated soundbar data. The separate packaged-process check covers hidden startup, second-launch handoff, and graceful exit.

The shared `Soundbar.Native/NativeController.cs` and `Protocol.cs` files are linked into the app without modifications. Calls execute on the MTA thread pool, outside WPF's STA. Reports remain authoritative, commands carry the observed session ID, and stale queued writes are never replayed on a replacement connection. No new Bluetooth transport is introduced by the native interface.

The screenshots in the README are rendered from native code with sample data. Physical checks and their limits are recorded in [HARDWARE-TEST.md](HARDWARE-TEST.md). Calibration, firmware flashing, and TCL account workflows still use TCL Home.

## Select soundbar

The selector separates devices detected in the current scan from saved/known records. An existing connection stays active while scanning. A failed connection stays in the selector with its current error; Scan again cancels a pending attempt and starts a fresh search. Closing the selector cancels its pending attempt too.

[Dark selector](images/native/select-soundbar-dark.png) / [Light selector](images/native/select-soundbar-light.png). These captures use simulated devices.
