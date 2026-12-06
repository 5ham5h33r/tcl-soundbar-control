# TCL S55H protocol notes

## Evidence and provenance

Static analysis was requested by the owner. Research files stay local under ignored .research/. No APK, decompiled source, app assets, service credentials, or firmware are committed.

- Package: com.tcl.tclhome
- Version: 7.1.4; version code: 70100265
- Download: [APKPure TCL Home](https://apkpure.net/tcl-home/com.tcl.tclhome/download), via the mirror's latest XAPK endpoint.
- XAPK SHA-256: 78f4bd8889e4c1b849dcaa2aa3271a70ef118358b6af3add02d14c76d83f3de4
- Base APK SHA-256: 36b6b5ff64af8d3fd17212dbb8864d578e7271bddffb9aa571480e3b63501f11
- APK signature verified with Android SDK apksigner.
- Signer SHA-256: 887f8dadfb3b1f2e09fee9f1e89efdfcbe53edcac65ac4f604ba501bb605c4bb
- Signer SHA-1: ab206344f4796ef32a131729b14899db3e1a993a (matches the mirror's listing).
- Decompiled with JADX 1.5.6. It reported 233 method errors in the large app. Control builders, S55H source/preset branches, and relevant state parsing were available for inspection.
- Compared with TCL's [S55H quick start guide](https://www.tcl.com/usca/content/dam/tcl/product/sound-bars/s-class/s55h/S55H-US_QSG.pdf).
- Initial lead: [community Home Assistant integration](https://github.com/benbridts/ha-tcl-home-bluetooth). Its framing and source map differ from this APK's S55H implementation and are not used here.

This is an original JavaScript implementation of observed protocol behavior. Native Windows BLE discovery, the F500 service, state reads, firmware reads, and the primary browser controls have been verified on the owner's S55H. See the hardware verification record below.

## Classes inspected

Paths below are relative to the decoded sources directory.

| Evidence                            | Class / method                                                                                                                                    |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header, length, checksum, settings  | com/tcl/libiotbase/utils/soundbar/ControllerDataUtil.java: setCommandHeader, getCheckSum, getSourceSetData, getSetVoiceData, tone/effect builders |
| Full-state query and report offsets | ControllerDataUtil.java: getAllData, parseData                                                                                                    |
| Direct BLE writes and service UUIDs | com/tcl/libiotbase/helper/BluetoothController.java                                                                                                |
| S55H family membership              | com/tcl/libiotbase/utils/soundbar/SoundBarCalibrationUtils.java: isSBarS55H, isSBarS                                                              |
| S55H source values                  | com/tcl/bmsoundbar/series9/view/IotP9SourceDialog.java: isSBarS branch                                                                            |
| Presets, effects, tone range        | com/tcl/bmsoundbar/series9/view/IotSoundbarP9SoundSettingActivity.java                                                                            |
| Playback, power, volume             | com/tcl/bmsoundbar/series9/view/IotSoundBarP9ControllerActivity.java                                                                              |
| Saved calibration selection         | ControllerDataUtil.java: getRcSelectData, getRcIndexData                                                                                          |
| New calibration cloud processing    | com/tcl/bmsoundbar/p733w/fragment/FragmentCalibrationUploadFile.java, com/tcl/bmsoundbar/api/SoundbarService.java                                 |

## BLE service

- Discovery advertisement noted by community implementation: 0000fff6-0000-1000-8000-00805f9b34fb. Name-based discovery is enabled too.
- APK control service: 0000f500-0000-1000-8000-00805f9b34fb.
- Alternate service observed by community integration: e49a25f8-f69a-11e8-8eb2-f2801f1b9fd1.
- Write: e49a25e0-f69a-11e8-8eb2-f2801f1b9fd1.
- Notify: e49a28e1-f69a-11e8-8eb2-f2801f1b9fd1.

Characteristics are resolved within a service because UUIDs can be duplicated. Notifications are enabled before reading state. Writes are serialized with 150 ms after completion. Write-with-response is preferred. The browser's requestDevice call runs from the Connect click and requests both candidate services.

## Wire frame

| Offset    | Meaning                                               |
| --------- | ----------------------------------------------------- |
| 0-1       | ASCII RC, bytes 52 43                                 |
| 2         | 01 for commands; observed replies use 02              |
| 3         | Type: 01 ordinary command/report, 05 full state       |
| 4         | Reserved 00                                           |
| 5         | Sum of bytes 6 through end, modulo 256                |
| 6-7       | Big-endian payload length after the eight-byte header |
| 8-9       | Command, high byte normally zero                      |
| 10 onward | Data                                                  |

Ordinary commands are 14 bytes, payload length six. A one-byte setting sits at byte 11; bytes 10, 12, 13 are zero. Negative tones use signed two's complement. Power is a toggle with value zero, not an absolute on/off command.

```text
Read all state: 52 43 01 05 00 07 00 06 00 01 00 00 00 00
Read version:   52 43 01 01 00 1e 00 06 00 18 00 00 00 00
HDMI eARC:      52 43 01 01 00 16 00 06 00 0f 00 01 00 00
Bluetooth:      52 43 01 01 00 1a 00 06 00 0f 00 05 00 00
Bass -6:        52 43 01 01 00 04 00 06 00 04 00 fa 00 00
Power toggle:   52 43 01 01 00 0c 00 06 00 06 00 00 00 00
```

## Commands implemented

Command identifiers are hexadecimal.

| Control             | Command | Values                                                  |
| ------------------- | ------- | ------------------------------------------------------- |
| Volume              | 02      | 0-100                                                   |
| Saved calibration   | 03      | 0 default; 1/2/3 saved slots                            |
| Bass / treble       | 04 / 05 | signed -6 to +6                                         |
| Power               | 06      | toggle, zero payload                                    |
| Previous / next     | 07 / 08 | zero payload                                            |
| Volume up / down    | 0b / 0c | zero payload                                            |
| Play/pause          | 0d      | toggle, zero payload                                    |
| Mute                | 0e      | 0/1                                                     |
| Source              | 0f      | 1 eARC, 2 optical, 3 AUX, 4 USB, 5 Bluetooth            |
| Start audio pairing | 10      | zero payload, distinct from app connection              |
| EQ preset           | 11      | 1 Music, 2 Voice, 3 Movie, 4 Game, 5 Sports, 6 Standard |
| DTS                 | 12      | 0/1                                                     |
| Night               | 13      | 0/1                                                     |
| Surround Enhance    | 14      | S55H app uses 0/1                                       |
| Dialogue Enhance    | 16      | S55H app uses 0/1                                       |
| Version query       | 18      | zero payload                                            |

The APK also has LED-color command 17, bass boost 15, channel EQ, and other models' controls. The S55H branches do not expose those controls; they are not assumed to apply here. The physical remote's available features can differ from the app.

## Reports

Single-property reports use type 1, value at byte 11:

| Report hex        | State                                               |
| ----------------- | --------------------------------------------------- |
| 84                | Volume                                              |
| 85                | Calibration slot                                    |
| 86 / 87           | Bass / treble                                       |
| 88                | Power: 0 standby, 1 on, 2 starting, 3 shutting down |
| 8f / 90           | Playing / mute                                      |
| 91 / 93           | Source / preset                                     |
| 94 / 95 / 96 / 98 | DTS / night / surround / dialogue                   |

Full-state reports use type 5. Absolute offsets: volume 10, slot 11, bass 12, treble 13, power 14, playing 21, mute 22, source 23, preset 25, DTS 26, night 27, surround 28, dialogue 30. Configured-slot flags are 33, 34, 35 when present.

The Android parser buffers by notification size. The JavaScript parser instead uses declared lengths, handles split headers and multiple frames, verifies checksums, caps lengths, and resynchronizes after corruption. The owner's S55H replies use protocol version 02, including nine-byte type-04 ACKs, a 42-byte full-state report, and a firmware string report. These checksums and offsets were verified against real captures and are regression-tested. Raw notifications remain in a bounded log for diagnosis.

A successful GATT write is not setting confirmation. Displayed values come from reports, reset on disconnect, and remain unknown when unreported. Commands are bound to the current connection session; failed toggles are never retried automatically.

## Gaps preventing complete feature parity

New calibration records measurements, uploads them to an authenticated voice-optimization cloud endpoint, receives coefficients, sends a larger calibration packet, and persists metadata in optimized-configs. This needs an authenticated account/device session and verification of the microphone measurement process. This local app does not perform that workflow. Existing on-device profiles can be selected without generating coefficients.

Firmware updating uses a separate catalog/download and OTA transfer workflow. No firmware is flashed and no arbitrary command console is exposed. Account/room/sharing metadata stays in TCL Home.

The implemented scope is the S55H's decoded local remote controls. These cloud workflows remain explicit follow-up work.

## Physical discovery observations

The S55H's classic audio pairing is separate from its BLE control address. The initially paired audio address did not expose a BLE device. While the phone could still control the bar, laptop scans returned many unrelated unnamed devices but no S55H advertisement. After phone Bluetooth was fully disabled and the bar restarted, a named S55H control advertisement appeared at strong signal strength, without advertised service UUIDs.

A native read-only connection to that positively identified device found F500 and both write/notify characteristics. The full-state and firmware requests succeeded. No settings were changed during this read-only check. The observed firmware string is SPA:075BT:035WL:030HDMI:030REGION:NA.

The UI supports unnamed devices only through a read-only product-key check after the TCL control service is found. Recognized S55H keys come from SoundBarCalibrationUtils.isSBarS55H. An unknown or non-S55H identity never enables settings. No identifiers or neighboring advertisements are committed.

## Browser hardware verification record

Verified in Chrome on Windows against the owner's S55H with firmware SPA:075BT:035WL:030HDMI:030REGION:NA:

- Each of HDMI eARC, Optical, AUX, USB, and Bluetooth produced a matching device report.
- Volume down/up changed the reported level and restored it.
- All six sound presets produced matching reports.
- Bass and treble were changed and restored.
- Mute, night, surround, dialogue, and DTS were toggled and restored.
- Saved Sonic 1 was selected and Default restored.
- The original source, volume, EQ mode, tone, effects, and profile were restored after testing.

Reports confirmed each action. These tests validate control state; they do not measure acoustic output. Power/standby, track playback, new calibration, and firmware flashing were not physically exercised. No captured device identifiers are committed.
