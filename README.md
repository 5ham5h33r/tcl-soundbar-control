# TCL Soundbar Control

A local web remote for the **TCL S55H**. Open it in Chrome or Edge on Windows and connect directly over Bluetooth LE.

Source selection, volume, mute, power, playback, six sound modes, bass, treble, sound effects, and saved AI Sonic profile selection are implemented from static analysis of TCL Home 7.1.4. No TCL account is required for these controls.

**Hardware status:** verified on the owner's S55H through Chrome: all five sources, volume steps, mute, all six presets, bass, treble, all four effects, and saved Sonic profile selection. State and firmware reads also work. Power/standby and media playback commands are implemented but not physically exercised. This is not a complete replacement for TCL Home: new room calibration and firmware updates still need the official app.

## Views

- **Controls:** a compact panel with input, volume, presets, tone, effects, and saved AI Sonic profiles together. The everyday controls fit 1280x720 and 1024x640 laptop viewports without page scrolling.
- **Remote:** a handset layout based on the official S55H remote, with a circular volume/playback pad and the original button groups. Source and Sound Mode cycle options; Bass and Treble select what the +/− buttons adjust. Direct input and profile selection remain alongside the handset.

Switch views without reconnecting. The selected view is remembered locally. The LED key is disabled because a verified S55H Bluetooth brightness command is not available. Connection help and logs open in dialogs.

## Run on Windows

Install Node.js 22 or newer, then:

```powershell
cd C:\Users\Shamsheer\Documents\GitHub\tcl-soundbar-control
npm start
```

Open [Soundbar Control](http://localhost:4173) in **Chrome or Edge**. A Windows launcher is also included:

```powershell
powershell -ExecutionPolicy Bypass -File .\Start.ps1
```

No dependency installation is needed to run the app. The server listens only on the laptop's loopback interface. Stop a foreground server with Ctrl+C.

1. Turn on Windows Bluetooth and the soundbar. Keep the laptop nearby.
2. Close TCL Home on the phone so it can release its control connection.
3. Click **Connect soundbar** and choose the control device named like tcl_B14S55H0_....
4. Select a source or adjust settings. Values update when the soundbar reports them.

Bluetooth control is separate from Bluetooth audio. You can control the bar while listening over HDMI eARC, Optical, or AUX. Starting audio pairing from device details may interrupt audio; the app asks first.

If discovery fails, expand **Connection help** and try **Show all Bluetooth LE devices**. Named devices must identify as S55H. For an unnamed device, the app checks the TCL control service and sends a read-only product-key query; settings stay locked unless the response matches a known S55H variant. If only unknown devices appear, turn Bluetooth fully off on the phone and restart the soundbar; closing the phone app alone did not release advertising during hardware testing. A fully powered-off bar may need to be woken before it advertises.

Use **Preview controls** to inspect the interface without hardware. Preview mode is clearly marked and never opens a Bluetooth connection.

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
```

Tests validate independent APK-derived packet vectors, signed tones, state decoding, stream recovery, GATT serialization, disconnect cleanup, and server isolation. Browser tests exercise a simulated soundbar, missing reports, failed connections, diagnostics export, and a phone viewport. Local browser tests use installed Microsoft Edge; CI installs Playwright Chromium.

Use feature branches, a pull request, passing CI, and a squash merge into main. Do not commit APKs, decompiled source, logs, or device identifiers. Downloads and static analysis belong under ignored .research/.

## Privacy and independence

No TCL credentials, cloud requests, third-party scripts, analytics, or remote fonts are used by the running app. The browser's device picker grants access to the chosen soundbar. Logs are held in memory and exported only on request.

This independent project is not affiliated with TCL. APKs and app assets are not redistributed. Runtime interface and protocol code was authored for this project.
