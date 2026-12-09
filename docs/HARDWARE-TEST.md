# S55H hardware verification

Automated tests simulate Bluetooth. Complete these checks on the physical bar before calling hardware integration verified.

1. Start the Windows app, turn on Windows Bluetooth and the bar, and close other controllers. Browser-only development mode can also be tested in Chrome/Edge.
2. Click Connect, select tcl_...S55H..., and compare initial source/volume with the bar. If values do not arrive, export a log before changing settings.
3. Switch between HDMI eARC and another connected source. Check actual audio and indicator as well as the app.
4. At a comfortable starting volume, test mute/unmute, one volume step, and a nearby absolute volume. Avoid maximum.
5. Check all six presets. Compare bass/treble at 0, -1, +1 with TCL Home; restore preferred settings.
6. Test night, surround, dialogue, and DTS against the official app or the bar's behavior.
7. Select configured Sonic profiles and restore the preferred profile. A blank slot is not a calibration.
8. With Bluetooth/USB audio, test previous, next, play/pause.
9. Test power/standby once. If standby disconnects BLE, wake and reconnect. Full power-off may stop advertising.
10. Disconnect/reconnect, reopen the tab, and test an out-of-range disconnect. Stale values must clear; queued commands must not run on a later connection.
11. Export diagnostics for any discrepancy. Review logs before sharing.

New room calibration, firmware flashing, and TCL account/room/sharing operations are not implemented. Keep TCL Home for those.

## Windows reconnection verification (2026-12-05)

On the owner's S55H, Chrome received live volume 23 and Bluetooth source reports using the existing GATT transport. Remembered-device restoration was then verified after a page reload and after closing and restarting the browser process, with no additional Bluetooth chooser. No sound settings or audio pairing were changed during these read-only checks.

Initial connection attempts sometimes failed in Windows. Waiting for a fresh advertisement from the permitted device and retrying recovered the link. Runtime UI remains responsive while reconnecting. Bluetooth audio pairing was left connected; a soundbar power cycle was not needed for the successful checks.

These checks do not establish reconnection behavior across every firmware version, every input after a cold power-on, or other Windows adapters. Previously verified source, tone, effects, preset, and profile controls remain documented in README. Power and track commands still need physical verification.

## Manual recovery follow-up (0.2.1)

Normal use of 0.2.0 later remained in connecting/reconnecting on the owner's laptop, despite the successful earlier scripted checks. That result did not establish reliable automatic startup behavior. Closing only the isolated control browser made the S55H advertisement visible again without a soundbar reset.

The updated manual picker then found the S55H and received live source/volume reports again. The working window was left open. Version 0.2.1 therefore defaults to manual selection, makes auto reconnect opt-in, and keeps Choose soundbar available to interrupt background attempts. Tests cover cancelled GATT operations and late callbacks so an old attempt cannot disconnect a newer selection.

## Manual saved-device follow-up (2026-12-08, local build)

The owner reported that manual Connect timed out with "Soundbar not found yet" and that Choose soundbar no longer listed the device. The saved-device path required a fresh advertisement before opening GATT, so that message could appear without attempting the permitted device at all. Manual Connect now tries the saved permitted device directly; optional background reconnect retains the advertisement wait and backoff. The explicit picker remains a separate recovery action.

A read-only Windows probe of the previously identified BLE control address could not enumerate the control service, and a scan did not see that address advertising. A second scan after fully closing the controller and its isolated browser also did not find the S55H. Windows reported its Bluetooth adapter and S55H audio entries as OK. The owner reported other controllers were closed. These observations do not establish why the control interface was unavailable. No Bluetooth reset, soundbar power cycle, audio unpairing, or settings writes were performed.

Simulated checks cover manual saved connection without advertisements, manual GATT failure followed by explicit picker recovery, and cancellation of background advertisement waits through Choose soundbar. Physical-device success with this local change remains unverified.

The owner's next manual attempt produced Chromium's "Bluetooth Device is no longer in range" error while Bluetooth audio playback continued. Chromium maps a missing cached device to that error, so it does not by itself prove physical distance or a failed radio connection attempt. A local update adds one advertisement refresh and one retry for this specific saved-device error, preserves raw errors in diagnostics, and displays control-specific wording. Permission lookup and packet generation are unchanged.

The owner confirmed TCL Home could connect during this incident. A subsequent Windows scan briefly found the named control device at strong signal; its address and name matched the existing browser grant. A later read-only service probe using the explicit random address type returned UNREACHABLE. This narrows the observed failure to the Windows/control path at that moment, but does not identify whether the cause is connection ownership, Windows discovery/driver behavior, or another intermittent condition. A successful physical app connection remains unverified.

## Owner-exported connection timeline (2026-12-08)

The owner subsequently connected using Connect and exported the session log. It shows a missing Chromium cache entry, a later Windows connection-attempt failure, a successful control-service setup, a service-retrieval disconnect on another attempt, and then another successful control-service setup with received state reports. This verifies the current local browser build can communicate with the physical soundbar, while initial connection/reconnection remains intermittent. The raw export stays in ignored private research storage.

The prepared follow-up bounds manual setup retries to three attempts, with 1.5s and 3s delays for the observed transient Windows failures. An advertisement refresh remains limited to once for the missing-cache error. Retries reuse the selected device and repeat only connection setup and state/version queries. Choose/Select soundbar cancels pending scans and waits; automatic reconnect cannot start a competing attempt during manual setup. Unsupported models, removed permission, and a cancelled picker are not transient setup errors.

The new retry behavior is covered by simulated tests and requires a separate physical reconnect check. The existing connected EXE is left running while this follow-up is staged. No evidence yet establishes that a full native rewrite would remove the intermittent Windows/control failure; the separate native service probe was also unreachable during the incident.

## Windows native comparison (2026-12-08, local 1.1.0)

A preserved copy of the running browser build received live state in 2 of 6 controlled reconnect cycles. One cycle stalled in service discovery. Instrumentation recorded gatt.connect reporting connected before getPrimaryService failed 80-235ms later with GATT Server is disconnected. No setting writes were sent during these tests.

A separate C# Windows SDK probe explicitly retaining GattSession.MaintainConnection, selecting the f500 service, registering ValueChanged, subscribing to notifications, and sending the established state query received valid reports in 3 of 3 initial cycles and 10 of 10 rapid reconnect cycles. A separate held session lasted about 66 seconds and received fresh reports on all 12 periodic state checks. The production native helper subsequently passed 5 of 5 reconnect cycles through its Python bridge and rejected every stale-session query after disconnect.

The Python/Bleak comparison completed session/service setup but received no reports in its tested configurations, including both GATT write modes and an added subscription delay. It is not used by the replacement. A bounded Windows ETW capture was collected and stopped; the available manifest events did not provide a useful link-disconnection reason. The observed browser setup failure and the successful native replacement are established; an underlying driver/firmware defect is not established. The installed MediaTek adapter driver matched the ASUS support listing, so no driver or registry changes were made.

The Windows app now uses the independently verified C# path for Bluetooth. The browser renders the existing interface and no longer owns device permissions, GATT, or the connection lifetime. Raw traces, device addresses, browser logs, and the owner's export remain in ignored private research files. Final packaged app reconnect/reload/tray checks are recorded separately after completion. No volume, source, power, pairing, or player actions were used in the diagnostic matrix.

## Final packaged 1.1.0 checks

The installed EXE passed 5/5 read-only reconnect cycles, 3/3 canceled-setup/reconnect races, and 2/2 full cold starts with valid live source/volume reports. Stale-session queries were rejected. Tray hide/show preserved the native session, one tray icon, and the existing 821x1328 physical-pixel window at 200% scaling. The native helper extracted by the EXE matched the tested helper's SHA-256. The app was left visible and connected. No diagnostic browser flags or ETW capture remained active.

The real UI also passed 5/5 Connect cycles, native Select soundbar, page reload, browser close/reopen, and tray hide/show with retained session identity. See [the connection investigation](CONNECTION-INVESTIGATION.md) for the matrix, observed failure stages, and scope limits. All physical diagnostics used only state/version queries.

## Native desktop stable release checks

The WPF app was installed locally and connected to the owner's S55H using the remembered device, without opening a browser or device picker. Repeated disconnect/reconnect checks and a clean process exit/relaunch all restored live reports. The final measured connection completed in about 4.5 seconds. Volume stayed at its baseline of 16; no sound-setting or playback writes were sent during these checks.

Switching Controls/Remote kept the connection. Closing with X hid the window, and a second launch reopened the same process with live volume intact. Separate packaged-process checks passed hidden startup, second-instance handoff, graceful `--exit`, and `--exit` when no instance exists. The media block also brought the active Spotify app forward without sending a playback command.

The stable UI links the same `NativeController.cs` and `Protocol.cs` as the working native backend; neither file changed. The native automation suite covers 133 assertions including 59 independent protocol vectors. These checks supplement the earlier protocol/hardware coverage; they do not claim a new physical exercise of power/standby, every audio route, or soundbar playback commands. Physical Bluetooth reliability still depends on the adapter, driver, and soundbar's available control service.

## Cold-cache recovery patch checks

The installed v1.1.1 patch connected with live reports and unchanged volume. Opening Select soundbar and completing a scan preserved that connection; the selector showed Connected rather than reporting its saved entry as missing. The old instruction to open Select soundbar was absent. The verified connection saved its Windows device record, and a clean exit/relaunch successfully reopened that remembered record. No sound-setting, source, audio-pairing, or power changes were sent during these checks.

The original cold-cache failure, discovery-only recovery, and the limits of the advertisement comparison are recorded in CONNECTION-INVESTIGATION.md. Forced cache misses and cancellation are additionally covered through injected discovery/lookup tests without resetting the owner's working Bluetooth stack.

## Effect switch pointer-input fix (v1.1.2)

The previous switch template failed native pointer hit testing even though programmatically invoking its click handler worked. The replacement provides a transparent 44 x 44 hit target around the unchanged switch face. New checks cover the Remote DTS switch and all four Sound settings targets, including their centers and outer corners.

The installed patch was tested with real OS mouse input on the owner's connected S55H. Night mode, Surround Enhance, Dialogue Enhance, and DTS Virtual:X each changed to the opposite state and back, with each change confirmed through the reported toggle state. All four original states were restored; volume and connection were unchanged. No Bluetooth, discovery, or protocol changes were required.
