# S55H hardware verification

Automated tests simulate Bluetooth. Complete these checks on the physical bar before calling hardware integration verified.

1. Start the app in Chrome/Edge, turn on Windows Bluetooth and the bar, close TCL Home on the phone.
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
