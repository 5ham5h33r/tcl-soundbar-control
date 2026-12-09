> Historical guide for [WPF Preview 1](https://github.com/5ham5h33r/tcl-soundbar-control/releases/tag/wpf-v1.1.0-preview.1). The current stable app is documented in [NATIVE-DESKTOP.md](NATIVE-DESKTOP.md).

# Native WPF preview

This is a separate Windows application. Its interface uses WPF controls and the same bundled vector icons as the existing app. It has no browser, WebView, local web server, Node or Python runtime.

Run `dist/wpf-preview/TCL-Soundbar-WPF-Preview.exe`. The .NET runtime is included. Keep the existing `TCL-Soundbar-Control.exe` and its shortcut; this preview does not replace either one.

## Trying it

The preview reads your saved soundbar choice once and keeps its own preferences under `%LOCALAPPDATA%\TCLSoundbarControl-WpfPreview`. Automatic reconnect starts off. Theme, view, window placement, Always on top and startup are independent of the installed app.

For a visual review while the installed app stays connected, click Expand, then Try demo. You can also inspect simulated controls with:

```powershell
.\dist\wpf-preview\TCL-Soundbar-WPF-Preview.exe --demo
```

Demo commands stay in memory and do not access the soundbar or Windows media. The window title identifies demo mode. The screenshots below use a separate capture fixture with sample media metadata.

For a real connection, exit the installed app from its tray menu first. Its X keeps its Bluetooth session alive. The preview refuses to compete with an installed controller that reports an active session. Use Connect for the saved soundbar, or its narrow arrow for Select soundbar.

X and Minimize hide the preview. A single tray click hides a foreground window or brings a hidden/covered window forward. Exit preview releases only the preview's controller. The tray also has Always on top and Windows startup options; its startup entry is separate from the installed app's entry. Starting hidden does not begin automatic reconnection until the controls have first been shown.

## Interface

The existing interface is the visual reference: its Windows Settings palette, Segoe UI/Bahnschrift typography, vector icons, instrument readout, physical handset, compact toolbar, selection motion and dialogs. Compact uses the same 410.5 x 664 DIP outer-window target, a 4 DIP taskbar gap and monitor-work-area clamping. Expanded placement is restored independently of the Bluetooth session.

| Controls, Dark                                                            | Controls, Light                                                             |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| ![Native compact Controls, Dark](images/native-preview/controls-dark.png) | ![Native compact Controls, Light](images/native-preview/controls-light.png) |

| Remote, Dark                                                          | Remote, Light                                                           |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| ![Native compact Remote, Dark](images/native-preview/remote-dark.png) | ![Native compact Remote, Light](images/native-preview/remote-light.png) |

[Expanded Controls, Dark](images/native-preview/controls-dark-expanded.png) / [Light](images/native-preview/controls-light-expanded.png) / [Expanded Remote, Dark](images/native-preview/remote-dark-expanded.png) / [Light](images/native-preview/remote-light-expanded.png).

The direct controls, source/mode readout icons, six presets, tone resets, effects, saved profiles, physical remote arrangement, PC Now Playing, device selection, connection log export and audio-pairing confirmation are retained. Keyboard focus and Windows UI Automation expose the sliders, reported selections and switches. Empty profiles and unavailable playback commands stay unavailable. The LED key remains disabled because the verified protocol has no LED command. Calibration, firmware updates and account features still use TCL Home.

Click anywhere in the Now Playing block to bring the observed player forward. Artwork, title, artist, and app name share one keyboard-accessible target. Browser playback opens a browser window; selecting an exact media tab is outside the Windows session API.

## Bluetooth boundary

`Soundbar.Desktop.csproj` links `NativeController.cs` and `Protocol.cs` from `Soundbar.Native`; it does not fork or edit them. Calls run on the thread pool's MTA, outside WPF's STA. UI changes do not mark settings confirmed from a completed write. Commands carry their observed session ID and are not replayed after reconnecting. Slider drafts stay visible while dragging or waiting for a matching report.

The normal preview owns its native controller directly. The development-only `--observe` option reads the installed app's snapshots without owning, changing or closing its connection. That mode is not required to run the standalone application.

## Verification

The 128 native checks cover protocol compatibility, accessible control actions, both views and themes, modal ownership, tone resets, profile availability, connection and appearance popovers, X/minimize/tray behavior and scroll-free reference layouts at 398 x 629, 380 x 640 and 1100 x 720 client DIPs. Captures are rendered from WPF code, not generated images. They contain sample soundbar/player data.

The shared Bluetooth engine already has the physical verification recorded in [CONNECTION-INVESTIGATION.md](CONNECTION-INVESTIGATION.md). Direct hardware writes from the WPF preview have not been exercised while the installed app owns the soundbar. A read-only native UI test preserves the installed controller's session ID. UI/fixture checks are not a claim of new physical-device verification.

The five UX questions were applied again: the Connect fallback stays one menu away; audio pairing is explained separately; disconnected/unknown/empty-player states have explicit recovery; familiar segmented controls and native keyboard patterns are retained; operation stays local without Wi-Fi. The reference app is used for layout comparison rather than a new design direction.

Build and verify on Windows with .NET SDK 10:

```powershell
.\desktop\build-wpf-preview.ps1
```

The build writes only `dist/wpf-preview`. It does not package or overwrite the installed launcher.
