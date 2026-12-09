# Windows connection investigation

Tested on December 8, 2026, with the owner's TCL S55H, ASUS ROG Zephyrus G14 GA403WR, Windows 11 Enterprise build 26300, and MediaTek Bluetooth driver 1.1045.0.566. Phone Bluetooth was off during the controlled comparison. Windows audio pairing remained in place.

## Observed failure

The preserved browser build received live state in 2 of 6 reconnect cycles. It sometimes failed immediately because Chromium's saved device was absent from its current cache. Other attempts returned success from gatt.connect, then failed during getPrimaryService 80-235ms later because GATT was already disconnected. Another cycle stalled during service discovery. These failures occurred before settings were sent.

The existing Connect path treated one setup failure as the end of the manual attempt. Reopening the picker did not fix the underlying GATT setup problem. A Windows Bluetooth audio connection did not establish that this separate control connection was available.

A bounded Windows ETW trace was collected and stopped. Its available manifest events did not supply a useful link-disconnection reason. The evidence identifies the failing browser/control stage; it does not establish a defective adapter or firmware. The installed driver matched the [ASUS support listing](https://www.asus.com/me-en/supportonly/ga403wr/helpdesk_download/), so no driver, registry, pairing, or Bluetooth-service changes were made.

## Replacement and verification

The Windows app now delegates Bluetooth to a bundled C# Windows SDK helper. It retains a GATT session through service discovery, notification subscription, and report handling. Connected state requires valid source and volume reports. The browser renders the existing interface and does not own GATT or its permissions.

| Physical check                                     | Result                                                                |
| -------------------------------------------------- | --------------------------------------------------------------------- |
| Preserved browser transport                        | Live reports in 2/6 reconnects                                        |
| Independent C# native rapid reconnects             | 10/10 with live reports                                               |
| Native held session                                | About 66 seconds; all 12 periodic state checks received fresh reports |
| Production helper through the Python bridge        | 5/5 reconnects; stale-session queries rejected                        |
| Real app Connect button                            | 5/5 reconnects                                                        |
| Real app Select soundbar                           | Connected through the in-app selector                                 |
| Page reload                                        | Same native session retained                                          |
| Browser close/reopen                               | Same native session retained                                          |
| Tray hide/show                                     | Same native session retained                                          |
| Installed EXE reconnect cycles                     | 5/5 with live reports; stale-session queries rejected                 |
| Installed EXE canceled setup followed by reconnect | 3/3; old cleanup did not disturb the replacement                      |
| Installed EXE full cold starts                     | 2/2; startup plus verified connection about 5-6 seconds               |
| Installed EXE tray hide/show                       | Same session retained; original window size and one tray icon         |

The packaged helper's SHA-256 matched the tested published helper. Diagnostic browser flags and the Windows trace were stopped. The installed app was left open and connected, with its existing desktop shortcut targeting the updated EXE.

The Python/Bleak probe could enumerate services and subscribe but did not verify state reports in the configurations tested. It is not used by the replacement. The successful native implementation uses the independently tested Windows SDK path and DataWriter buffers.

## Lifetime, commands, and remaining coverage

Connection setup has a 30-second bound and at most three attempts. Select soundbar can cancel an attempt. Connection request ordering, generation checks, and session IDs prevent an older attempt or queued command from acting on a replacement connection. Event subscriptions are explicitly removed during teardown. A closed session clears live state; late reports from a dead generation are ignored. Settings and playback commands are never automatically retried.

The existing source, mode, tone, effects, profile, and remote packet definitions were preserved. Fifty-nine cross-language compatibility vectors verify native command validation and report decoding, including signed tone values, version-2 responses, corruption, and rejection of SET echoes as state. The automated suite passed 20 JavaScript unit tests, 79 desktop tests, and 79 browser/UI tests.

All physical diagnostic commands were state/version queries. Volume, source, power, pairing, and player actions were not used. Raw exports, addresses, nearby device observations, trace files, and diagnostic browser logs remain in ignored private research storage.

These results cover this laptop and soundbar while awake, on the current Bluetooth input. They do not establish every firmware/adapter combination or prolonged sleep/resume, standby, or competing-controller behavior. The earlier browser implementation's setting-control hardware checks and the native tests are distinguished in HARDWARE-TEST.md.

## Cold Windows cache recovery (v1.1.1)

On the next cold-start failure, the S55H was awake on Bluetooth input and connected to the laptop for audio. Phone Bluetooth was off. Windows' radio was On. Nine saved-address attempts returned no Bluetooth LE device object in roughly 7-14 ms, before GATT service discovery began. The old retries repeated the same unresolved address without refreshing Windows discovery.

A separate 10-second scan received 378 advertisements from other devices and none matching the saved control address or S55H name. Unpaired endpoint snapshot enumeration timed out. The audio endpoint remained connected; its address differed from the control address.

A later scan with extended advertisements allowed observed S55H broadcasts. A simultaneous comparison then received 17 exact saved-name advertisements in each watcher, with the original saved address unchanged. This comparison does not establish that the peripheral is exclusively using extended advertising. It does establish that the device became resolvable after fresh discovery. The unchanged installed v1.1.0 app subsequently connected without a pairing reset, power cycle, source change, or volume change.

Microsoft documents that [FromBluetoothAddressAsync can return null when an unpaired device is absent from Windows' cache](https://learn.microsoft.com/en-us/uwp/api/windows.devices.bluetooth.bluetoothledevice.frombluetoothaddressasync), and recommends advertisement watching or device enumeration to populate that cache.

The patch retains the Windows device ID after verified connection, tries that record first on future connections, and performs one bounded discovery refresh when resolution fails. Discovery uses a nonblocking endpoint watcher alongside active advertisement watching, with extended advertisements allowed. It never waits indefinitely for unpaired snapshot enumeration. Only the saved address or one unambiguous exact advertised identity can replace the saved target; another S55H or duplicate identities cannot be selected silently. Settings still require the existing reported-state/session checks and are never replayed by recovery.

The selector distinguishes detected devices from saved/known records, suppresses unrelated old connection errors, and keeps its own failure next to the available retry action. Opening it pauses background reconnects; Scan again and closing the selector can cancel its pending attempt. Private traces and identifiers remain under ignored research storage.
