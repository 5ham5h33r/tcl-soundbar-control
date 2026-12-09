# TCL Soundbar Control

A native Windows remote for the **TCL S55H**. Change its input, volume, and sound settings from your laptop. No browser, TCL account, or internet connection is needed. The Windows app includes its .NET runtime.

**[Download TCL-Soundbar-Control.exe](https://github.com/5ham5h33r/tcl-soundbar-control/releases/latest)** and double-click it. Windows 10/11 x64 with Bluetooth is required. The app is unsigned.

## Screenshots

These are native WPF captures with simulated soundbar state and sample media metadata.

| Controls - Dark                                                                                          | Controls - Light                                                                                            |
| -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| [![Native Controls in Dark](docs/images/native/controls-dark.png)](docs/images/native/controls-dark.png) | [![Native Controls in Light](docs/images/native/controls-light.png)](docs/images/native/controls-light.png) |

| Remote - Dark                                                                                      | Remote - Light                                                                                        |
| -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| [![Native Remote in Dark](docs/images/native/remote-dark.png)](docs/images/native/remote-dark.png) | [![Native Remote in Light](docs/images/native/remote-light.png)](docs/images/native/remote-light.png) |

[Expanded Controls: Dark](docs/images/native/controls-dark-expanded.png) / [Light](docs/images/native/controls-light-expanded.png). [Expanded Remote: Dark](docs/images/native/remote-dark-expanded.png) / [Light](docs/images/native/remote-light-expanded.png).

## Connect and use

1. Turn on Windows Bluetooth and the soundbar. Exit any other soundbar controller before connecting.
2. Click **Connect**. On first use, select your S55H control device. The small arrow beside Connect opens **Select soundbar** whenever you need to choose again.
3. Use Controls or switch to Remote. The app remembers your soundbar, appearance, and view. **Reconnect automatically** is optional in Device & connection details.

Windows audio pairing and the soundbar's Bluetooth LE control connection are separate. Audio can work while controls are disconnected. Connect reuses the saved control device; Select soundbar provides discovery and recovery. Settings follow soundbar reports, and pending commands are never replayed on a new session.

**Compact** docks the window above the bottom-right taskbar area and respects display scaling. **Expand** restores the previous placement. X and Minimize hide the app while preserving its connection. Click the tray icon to show/hide it. The tray menu contains **Always on top**, **Run at Windows startup**, and **Exit**. Only Exit ends the app's connection.

**System, Light, and Dark** appearances use Windows Settings colors. Tone and effects move into Sound settings in the compact window. Sliders keep their requested value while waiting for a device report, and the input underline slides to the reported selection. Short windows retain scrolling so controls remain readable.

**Now Playing** reads the active Windows media session. Click its artwork, title, artist, app name, or remaining space to open the player. Previous/play/pause/next target that observed session. For browser playback, the app opens a browser window rather than selecting a particular tab. Hide Now Playing in device settings. No media history is uploaded or written to connection logs.

When updating, choose **Exit** from the old controller's tray before replacing its EXE. The native preview's saved preferences and soundbar are retained. The previous browser-based Windows app remains available in [earlier releases](https://github.com/5ham5h33r/tcl-soundbar-control/releases).

See the [native desktop guide](docs/NATIVE-DESKTOP.md) for installation, shortcuts, window behavior, and build details.

## Features and limits

| Feature                                               | Status                                         |
| ----------------------------------------------------- | ---------------------------------------------- |
| HDMI eARC, Optical, AUX, USB, Bluetooth inputs        | Implemented                                    |
| Volume 0-100, steps, mute, power/standby              | Implemented; wake depends on advertising       |
| Standard, Movie, Music, Voice, Game, Sports           | Implemented                                    |
| Bass/treble -6 to +6, independent reset to 0          | Implemented                                    |
| Night, Surround Enhance, Dialogue Enhance, DTS        | Implemented                                    |
| Default and saved Sonic 1/2/3 profiles                | Implemented; empty slots stay unavailable      |
| Soundbar previous/next/play/pause                     | Implemented for Bluetooth/USB                  |
| Windows Now Playing and player activation             | Implemented for exposed Windows media sessions |
| Firmware version, live state, connection log export   | Implemented                                    |
| New calibration, firmware updates, TCL accounts/cloud | Use TCL Home                                   |
| LED brightness and other models' channel/EQ settings  | No verified S55H command; not sent             |

The protocol was implemented from static analysis of TCL Home 7.1.4. The established hardware coverage includes sources, volume, mute, presets, tone, effects, and saved profiles. Windows native connection and lifetime checks are documented separately; power/standby and soundbar playback commands have not been physically exercised. See [protocol evidence](docs/PROTOCOL.md), [hardware checks](docs/HARDWARE-TEST.md), and the [connection investigation](docs/CONNECTION-INVESTIGATION.md).

## Development

Build the Windows app with the .NET 10 SDK:

```powershell
.\desktop\build-native.ps1
.\dist\native\TCL-Soundbar-Control.exe
```

Optionally install the tested build locally with Desktop/Start menu shortcuts:

```powershell
.\desktop\install-native.ps1
```

The native build runs 152 isolated checks, including 59 independent protocol vectors. Windows CI also checks the packaged process, single-instance handoff, clean exit, and tray/window lifecycle. Version tags publish the tested artifact after all release checks pass. The WPF app links the established native Bluetooth engine directly; it does not introduce a new transport.

The web interface remains available for development with Node.js 22 or newer:

```powershell
npm ci
npm run check
npm start
```

Open [localhost:4173](http://localhost:4173) in Chrome or Edge. Browser-only mode uses Web Bluetooth and its permission picker; native Windows connections and tray/window control are provided by the EXE. The 20 JavaScript tests and 79 browser tests remain regression coverage for the protocol and web app.

Follow [DESIGN.md](DESIGN.md), the [design audit](docs/DESIGN-AUDIT.md), and [five-question UX review](docs/UX-REVIEW.md). Use feature branches, a PR, passing CI, and a squash merge. Do not commit APKs, decompiled source, traces, or device identifiers; use ignored `.research/` or `artifacts/` directories.

## Privacy and independence

The native app talks directly to Windows Bluetooth and media APIs. It opens no local web server and loads no browser, remote scripts, fonts, analytics, or TCL services. Track metadata is used only for the visible media block; player activation uses the Windows-reported app identity rather than a URL from track metadata. A current-user-only named pipe handles reopening and clean exit.

Device choice and preferences remain in the native app's historical `%LOCALAPPDATA%\TCLSoundbarControl-WpfPreview` directory for upgrade compatibility. Connection logs remain in memory until Exit and are exported only on request. Forget soundbar removes the saved control choice without removing Windows audio pairing.

This independent project is not affiliated with TCL. APKs and TCL app assets are not redistributed. Interface and protocol code was authored for this project. Bundled Lucide outlines use the notices in [ICONS-LICENSE.txt](public/ICONS-LICENSE.txt); release downloads include runtime and dependency notices.
