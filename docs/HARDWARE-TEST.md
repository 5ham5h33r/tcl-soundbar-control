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
