# TCL Soundbar Control

A local remote for the **TCL S55H**. The Windows app uses a native Windows Bluetooth LE session and opens its controls in a small tray window. Chrome or Edge renders the interface; it does not own the Windows Bluetooth connection. Automatic reconnection is optional. No TCL account or internet connection is needed to use it.

Source selection, volume, mute, power, playback, six sound modes, bass, treble, sound effects, and saved AI Sonic profile selection are implemented from static analysis of TCL Home 7.1.4. No TCL account is required for these controls.

**Hardware status:** the established protocol was verified on the owner's S55H through the earlier browser transport: all five sources, volume steps, mute, all six presets, bass, treble, all four effects, and saved Sonic profile selection. Native Windows state/version reads and reconnect/lifetime checks are verified separately in [hardware verification](docs/HARDWARE-TEST.md). Power/standby and media playback commands are implemented but not physically exercised. This is not a complete replacement for TCL Home: new room calibration and firmware updates still need the official app.

## Native WPF preview

A separate [native WPF preview](docs/NATIVE-PREVIEW.md) keeps the existing interface and shared Bluetooth engine while removing the browser from the UI. It builds to `dist/wpf-preview/TCL-Soundbar-WPF-Preview.exe` and has separate settings. The installed launcher and the screenshots below still describe the established app. The preview guide includes its own current screenshots and verification limits.

## Screenshots

The current UI, using simulated soundbar state and sample Windows media data. The cover artwork is an original sample, and no private listening history is shown. Select an image to view it at full size.

| Controls - Dark                                                                                                                                       | Controls - Light                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [![Controls in Dark appearance, showing Bluetooth, Music mode and Windows Now Playing](docs/images/controls-dark.png)](docs/images/controls-dark.png) | [![Controls in Light appearance, showing volume, inputs, sound modes, tone and effects](docs/images/controls-light.png)](docs/images/controls-light.png) |

| Remote view                                                                                                                                      | Compact view                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| [<img src="docs/images/remote.png" alt="Remote view with the physical handset layout and current settings" width="280">](docs/images/remote.png) | [<img src="docs/images/compact.png" alt="Compact v1 controls with Windows Now Playing and Sound settings" width="280">](docs/images/compact.png) |

The arrow beside Connect opens [Select soundbar](docs/images/select-soundbar.png) inside the Windows app.

## Views

- **Controls:** an amplifier-style volume/input/mode readout, direct connector selectors, and a quieter column for tone, effects, and saved AI Sonic profiles. The everyday controls fit 1280x720 and 1024x640 laptop viewports without page scrolling. The G-Helper-sized tray panel also fits its main controls in roughly 397x604 CSS pixels, including both appearances and views.
- **Remote:** a handset layout based on the official S55H remote, with a circular volume/playback pad and the original button groups. Source and Sound Mode cycle options; Bass and Treble select what the +/− buttons adjust. The companion panel opens direct input and profile selection in focused dialogs.

The default layout gives larger windows more breathing room and tightens for laptop screens. **Compact** docks the Windows app at the bottom-right of the current display, above the taskbar. Expand restores the previous size and position. It also selects a remembered phone layout: a narrow single column with Sound settings in a focused panel, even on a desktop. The tray-sized layout uses one toolbar row and a bottom utility row so its main controls fit without scrolling. Smaller windows and high zoom keep normal scrolling to preserve readable controls. Auto is checked without page scrolling at 1280x720, 1024x640, and 390x844 in both views. Compact keeps the same phone-style presentation across devices. In the tray layout, Connect stays in the toolbar; Choose soundbar is in device settings and remains visible in expanded view. Help, device settings, appearance, and Expand use clear icons with tooltips. Tone, effects, and saved profiles remain in Sound settings. At high zoom or smaller heights, scrolling remains available so controls stay readable.

**Appearance** in the bottom bar offers **System**, **Light**, and **Dark**. Both palettes follow Windows Settings: neutral gray surfaces with restrained blue accents. Light uses a light readout; Dark uses charcoal. System follows Windows automatically; an explicit choice is remembered locally. Appearance changes keep your connection and settings intact.

Sound modes, effects, navigation, utilities, and current-state readouts use consistent outline icons. Main controls use larger labels and 44px targets. **AI Sonic profiles** opens saved calibrations in a dialog; **Sound settings** provides tone/effects in the phone layout.

Controls/Remote, sound modes, and the remote adjustment selector use a sliding selection indicator. The selected sound mode still follows a device report. Each tone row has a reset-to-0 button. Temporary command locks preserve brightness and keyboard focus, with quiet busy indicators; genuinely unavailable controls remain disabled. Slider thumbs and their numbers hold the requested value while awaiting a soundbar report, instead of flashing to the old level. Successful changes do not add redundant messages; failures and missing-response warnings still appear.

Switch views without reconnecting. The selected view is remembered locally. The LED key is disabled because a verified S55H Bluetooth brightness command is not available. Connection help and logs open in dialogs.

## Download and run on Windows

1. Download **[TCL-Soundbar-Control.exe from the latest release](https://github.com/5ham5h33r/tcl-soundbar-control/releases/latest)**.
2. Double-click it. The controls open above the bottom-right taskbar area in a small app window. Chrome or Edge renders the controls inside the native tray window. Bluetooth is handled by Windows through the bundled native component. No Node.js, npm, Python, or installer is required.
3. Turn on Windows Bluetooth and the soundbar, then click **Connect soundbar** or **Choose soundbar**.

Select the S55H control device once in the app. Existing explicit device choices migrate from the previous Windows app automatically. The native Windows component remembers that choice locally. Manual connection is the default: click Connect to open the saved Windows control session without a picker. The app does not connect by itself unless you enable automatic reconnection. You can opt in to **Reconnect automatically** in device details. **Select soundbar** in the small arrow beside Connect opens the in-app soundbar selector and cancels background attempts. **Choose soundbar** in device details provides the same fallback. If several S55H control devices appear, choose yours. Connection preferences and **Forget soundbar** are in **Device & connection details**.

A disconnected soundbar is retried with backoff only after you opt in to automatic reconnection. Old values clear and controls lock when the connection drops; reconnecting reads current values without replaying settings. Clicking **Disconnect** pauses reconnection until you click **Reconnect** or open the app again.

The launcher puts a wave icon in the Windows notification area beside the clock (it may initially be under the **^** hidden-icons arrow). **Left-click once** to show or hide a small controls panel at the bottom-right of your primary screen, above the taskbar. The panel and Compact retain the G-Helper reference width with a shorter height: 821x1328 physical pixels at 200% scaling, adjusted for Windows scaling on the destination display and clamped to available screen space. Hiding keeps the native soundbar connection alive; clicking again restores it without reconnecting. Light, Dark, Controls, and Remote work in the panel.

Right-click the icon for **Open soundbar controls**, **Always on top**, **Run at Windows startup**, or **Exit**. **Always on top** keeps the controls above ordinary windows while visible. It is off by default, applies immediately without reconnecting, and is remembered across launches. X and tray hiding still hide the controls; Compact and Expand retain your choice. Startup is off by default. Check it to launch quietly in the tray when you sign in; uncheck it to remove the startup entry. It applies only to your Windows account and needs no administrator access. Keep the EXE in a permanent folder; if you move it, enable startup again from the new location. Starting in the tray does not open a Bluetooth connection until you open the controls. Exit closes the controls and stops the launcher. The window remains resizable and can be maximized when you want more space. Its **X** hides to the tray and keeps the existing Bluetooth session alive. A tray click brings a covered or minimized window forward on the first click; clicking while the panel is exposed hides it. Running the executable again reveals the existing controls at the bottom-right. Windows decides which tray icons are pinned beside the clock; drag the wave icon out of **^** to keep it visible.

Windows 10/11 x64, Bluetooth LE, and Chrome or Edge are required. The executable is unsigned, so Windows may show an unfamiliar-publisher prompt. Releases include a SHA-256 checksum and dependency license notices. The repository is private; access is required to download its releases.

If discovery fails, check that the soundbar is on. Disconnect other controllers or TCL Home if they hold its control connection; audio pairing can stay connected. Connect uses a retained Windows GATT session, waits for live reports before enabling controls, and makes at most three setup attempts. Select soundbar lists nearby control devices and your saved device. Failed settings or playback commands are never retried or replayed on a later session. Automatic reconnect remains optional.

The Windows app no longer uses Web Bluetooth for hardware control. Browser-only development mode retains the browser transport. The native backend passed the reconnect, cancellation, cold-start, and held-session checks in the [connection investigation](docs/CONNECTION-INVESTIGATION.md); those checks do not establish reliability for every adapter, firmware, input, or resume scenario.

Bluetooth control is separate from audio pairing. Leave the bar on HDMI eARC, Optical, AUX, or any other input while controlling it. Starting audio pairing from device details may interrupt audio; the app asks first.

Use **Try demo** to explore simulated controls without hardware. **Demo mode** is clearly marked and never sends soundbar commands. The demo entry is hidden while a real soundbar is connected.

To update, choose **Exit** from the tray menu before replacing the EXE in its existing folder, then open it again. Your shortcut and saved preferences stay in place.

## Now Playing on this PC

The Windows app shows the current Windows media session below volume in **Controls**, with title, artist, artwork and previous/play/pause/next buttons. These buttons control the named PC player, including when the soundbar is on AUX. The physical Remote view retains its soundbar commands.

Only players that publish a Windows media session appear. The panel hides when no track information is available, and it never invents track data. It describes playback on this PC, not audio from a phone, TV or another soundbar input. Unsupported playback buttons are disabled. Browser-only mode and Demo mode do not access Windows media.

Turn **Show Now Playing** off in device settings to hide it. The choice is remembered locally. Artwork is reduced to a small thumbnail in memory; media information is not written to logs, uploaded or fetched from a separate music service. Local media endpoints require the app's token, and playback requests also require the exact app origin. Commands target the observed session and are never retried automatically after a player change.

The compact width is unchanged. Its height increases by only 24 logical pixels (3.75%) to keep the existing readable controls and click targets. Both themes, Controls and Remote fit the supported tray size without scrolling. Short windows, high zoom and long errors retain normal scrolling.

## Browser-only development mode

With Node.js 22 or newer installed:

```powershell
npm start
```

Open [Soundbar Control](http://localhost:4173) in Chrome or Edge. Compact changes this tab's page layout; automatic window sizing requires the Windows app. This mode connects directly through the browser's Bluetooth picker. Native Windows connections are provided by the executable; this laptop's browser does not expose the permitted-device API needed for that behavior in a standalone web page.

Browser-only **Connection help** includes **Show all Bluetooth LE devices** for advanced discovery. Unnamed devices require a read-only product check before settings are enabled.

## Coverage

| Feature                                                          | Status                                                       |
| ---------------------------------------------------------------- | ------------------------------------------------------------ |
| HDMI eARC, Optical, AUX, USB, Bluetooth inputs                   | Implemented                                                  |
| Volume 0-100, volume steps, mute                                 | Implemented                                                  |
| Power/standby toggle                                             | Implemented; wake depends on device advertising              |
| Previous, next, play/pause                                       | Implemented for Bluetooth/USB                                |
| Standard, Movie, Music, Voice, Game, Sports                      | Implemented                                                  |
| Bass and treble -6 to +6                                         | Implemented                                                  |
| Night, Surround Enhance, Dialogue Enhance, DTS                   | Implemented using the S55H app's on/off controls             |
| Default and saved Sonic 1/2/3 profiles                           | Implemented; empty slots disabled when reported              |
| Firmware version and live state                                  | Implemented                                                  |
| Connection log export                                            | Implemented; stays local until exported                      |
| Create a new AI Sonic calibration                                | Not implemented; TCL cloud measurement/optimization workflow |
| Edit cloud calibration names, rooms, sharing, TCL account        | Not implemented; authenticated TCL services                  |
| Firmware download and flashing                                   | Not implemented; official update/catalog workflow            |
| LED colors, seven-band custom EQ, other models' channel settings | Not exposed by TCL Home's S55H branch; not sent here         |

See [protocol evidence](docs/PROTOCOL.md) and the [hardware test checklist](docs/HARDWARE-TEST.md). Unsupported capabilities are documented in the interface.

## Development

```powershell
npm ci
npm run check
python -m pip install -r desktop/requirements.txt
python -m unittest discover -s desktop/tests -v
```

Build the Windows executable locally (Python 3.12 x64 and the .NET 10 SDK required):

```powershell
./scripts/build-windows.ps1
./dist/TCL-Soundbar-Control.exe
```

The build script creates an isolated environment and installs pinned build dependencies. Windows CI runs launcher tests, builds the executable, smoke-tests its bundled runtime and server, and uploads an artifact. Version tags publish that tested artifact as a GitHub Release.

Use [DESIGN.md](DESIGN.md) as the UI source of truth. The [design-tells audit](docs/DESIGN-AUDIT.md) records the additional user-requested guardrail, scanner result, manual review, and deliberate exceptions. Read the [five-question UX review](docs/UX-REVIEW.md) for the design decisions, familiar-app comparisons, failure cases, and remaining usability gaps.

Tests validate independent APK-derived packet vectors, signed tones, state decoding, stream recovery, GATT serialization, disconnect cleanup, and server isolation. Browser tests exercise a simulated soundbar, missing reports, failed connections, diagnostics export, and a phone viewport. Local browser tests use installed Microsoft Edge; CI installs Playwright Chromium.

Use feature branches, a pull request, passing CI, and a squash merge into main. Do not commit APKs, decompiled source, logs, or device identifiers. Downloads and static analysis belong under ignored .research/.

## Privacy and independence

The launcher serves app files only on 127.0.0.1. Its window-layout endpoint accepts only Compact/Auto and targets its own browser app window. Native media endpoints read the current Windows player and accept only previous/next/play/pause for an observed session. Private media reads require a per-launch token; commands and window resizing also require a same-origin request. Native Bluetooth state and commands use private loopback endpoints protected by the app token; command requests additionally require the exact app origin. The native helper independently validates S55H packets and binds every write to the active connection session. The helper communicates with the launcher only over its owned stdin/stdout pipes.

The Windows process owns a self-contained .NET helper that opens a retained Windows GATT session, subscribes to notifications, and verifies source/volume reports. The UI talks to the launcher through authenticated loopback endpoints. Every command includes the current session ID, so an old queued command cannot affect a replacement connection. Closing or reloading the rendering page does not disconnect the soundbar; Exit releases the native session. Device choice and reconnect preference stay under `%LOCALAPPDATA%\TCLSoundbarControl\native-soundbar.json`. Forget soundbar clears that saved choice without removing Windows audio pairing.

No TCL credentials, cloud requests, third-party scripts, analytics, or remote fonts are used by the running app. Windows connection logs remain in memory in the native helper until you exit the app and are exported only on request. Closing the rendering page preserves the connection and its logs. Diagnostics omit Bluetooth addresses and permission IDs.

This independent project is not affiliated with TCL. APKs and app assets are not redistributed. Interface and protocol code was authored for this project. Selected Lucide SVG icons are redistributed under their ISC/MIT notices in [ICONS-LICENSE.txt](public/ICONS-LICENSE.txt).
