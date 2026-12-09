# UX pressure test

This is a design and engineering review using the five questions below. Automated checks and hardware checks are recorded separately; this is not a substitute for observing first-time users.

## Current compact review (unpublished local preview)

1. **Where will users drop off?** Finding the correct Bluetooth control device remains the largest setup risk. Two adjacent Connect/Choose actions also made a routine task look like a decision. Compact now keeps Connect as its one connection action. Choose soundbar remains in device settings and in the expanded header, with its recovery behavior unchanged. Theme no longer competes visually with audio controls.
2. **Which assumptions failed?** Users should not need to distinguish connecting to a saved device from opening a new picker. They also do not naturally distinguish X from hiding to the tray: the owner's question exposed that gap. X and tray hiding now preserve the same page and connection. Exit is the explicit way to close the controls and disconnect. This resolves the reported close-versus-hide expectation gap in the native window layer.
3. **Three edge cases.** A pending or retrying connection must still permit a new manual choice from device settings. Resizing must preserve the same chooser node/handler and avoid moving a focused action into a closed dialog. Appearance must work with blocked storage, an already-selected choice, keyboard navigation, Escape and outside-click dismissal. Tests cover these cases, along with stale state on disconnect and normal scrolling in unusually short windows.
4. **Three familiar-app checks.** Against Windows Settings, secondary preferences should stay quiet and retain readable labels when opened. Against Apple Home's accessory-control pattern, the main surface should prioritize the current device and its controls over setup actions. Against the requested G-Helper tray interaction, hide/show should reuse the same window and session. The native frame now follows the requested persistent-tray flow: X hides, Exit closes, and a covered window is revealed on one tray click.
5. **Low context, no technical experience, or bad Wi-Fi?** Connect is the clear first step. Recovery copy points to device settings, icon controls have accessible names and hover explanations, and the theme popup names all three options. Runtime assets and controls stay local. Bluetooth discovery, competing phone connections, and the unsigned executable remain practical friction points.

**Verdict:** the compact hierarchy is clearer; this is a design review supported by automated checks, not a usability-study result or a guarantee of Bluetooth availability. Both views, palettes, fitted window sizes, manual recovery, appearance dismissal, and native tray session preservation are checked. Native session tests use simulated Bluetooth; the owner's physical close/reopen report is not dismissed by those tests. Bluetooth transport and reconnection logic are unchanged. Compact now uses one toolbar row and a shorter bottom-right panel, with both views checked at the resulting content size.

## Earlier review passes

The following records earlier decisions and evidence. The current compact review above and DESIGN.md take precedence where presentation has changed.

## 1. Where are users most likely to drop off?

**Downloading and starting the app.** Requiring Node, a terminal, and a remembered URL would block many users. The Windows release is a single executable that opens the browser and keeps a notification-area menu for reopening or exiting. It is unsigned; Windows' unfamiliar-publisher prompt remains a first-launch friction point. Signing needs a publisher certificate and is not implied by a successful build.

**Finding the right Bluetooth device.** Audio pairing and Bluetooth control are different interfaces. The familiar browser picker shows control candidates. Selecting a named S55H validates its control service; choosing an unnamed candidate additionally requires a read-only product check. Several nearby devices still require an explicit choice. Search and connection states give feedback and failures explain what to try. Broad discovery is kept in connection help for browser-only troubleshooting.

**Returning to the app.** The user's explicit soundbar choice is saved locally. Manual selection is the default. Users may opt in to reconnection on launch and after a dropped link. The always-available Choose soundbar action interrupts background work and opens the familiar picker. Manual disconnect and turning off the reconnect preference stop its active wait. Choose soundbar remains available during a pending connection.

**Choosing another control.** Input, presets, tone, effects, and profiles share one view. Adaptive spacing uses the available window size; a remembered Compact toggle provides a denser alternative. Help and diagnostics use dialogs. The remote view shares the same connection and state.

## 2. What assumptions might not be true?

| Assumption                                                   | Design response                                                                                                                                                                                                    |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Chrome can reopen an approved device on every laptop         | The current laptop does not expose getDevices. The Windows launcher supports an optional permitted-device mode in its own profile. Manual device selection stays the default and remains available during retries. |
| Closing TCL Home releases Bluetooth                          | It did not during hardware testing. Help says to turn phone Bluetooth fully off if needed.                                                                                                                         |
| A successful write means the soundbar changed                | Selected values follow device reports. A missing confirmation produces a message rather than a false success.                                                                                                      |
| There is exactly one soundbar nearby                         | Multiple results require explicit selection.                                                                                                                                                                       |
| Every saved Sonic slot contains a calibration                | Empty slots reported by the bar are disabled. Setup remains in TCL Home.                                                                                                                                           |
| Familiarity with the physical remote makes every key obvious | Readouts and direct inputs sit beside the handset. The + / - adjustment is explicitly labeled.                                                                                                                     |
| Internet access is available                                 | Runtime assets are served locally and Bluetooth runs in the browser. There are no runtime cloud calls, external fonts, or analytics.                                                                               |

## 3. Three edge cases

1. **The saved soundbar is off, out of range, or Bluetooth is disabled.** Keep its identity, show a reconnecting state with recovery guidance, clear old readouts, disable controls, and retry with backoff. Choose soundbar and Forget remain available. Reconnection sends state/version queries and does not replay previous settings.
2. **Two S55H devices appear.** Use the browser's device picker to select the intended control device. Do not connect until a choice is made. If selection is cancelled, keep controls locked and allow another search.
3. **The desktop host stops while its page is open.** Failed polls clear live values and explain that the executable must be reopened. A stale browser tab cannot keep pretending to control the soundbar.

Additional checks cover cancelling a pending connection, stale callbacks after a new selection, invalid commands, unsupported devices, unavailable profiles, connection loss during a command, phone-sized layouts, and unavailable browser Bluetooth.

## 4. How does the flow compare with three familiar apps?

These are interaction references, not claims of equivalent functionality.

| Reference                                                                  | Familiar expectation                                                              | Applied here / remaining gap                                                                                                                                                         |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Apple Home](https://support.apple.com/en-ph/guide/home/hmeb738f98cf/mac)  | Direct accessory controls, with details separated from everyday actions           | The main panel controls one soundbar immediately; device details are in a dialog. Rooms, scenes, and multiple-device dashboards are outside this app's scope.                        |
| [Google Home](https://support.google.com/googlehome/answer/7072489?hl=en)  | A clear volume slider for the selected device                                     | Large reported volume, step buttons, mute, and a persistent connection status. There is no speaker-group control.                                                                    |
| [Spotify Now Playing](https://support.spotify.com/al/article/now-playing/) | Familiar previous / play-pause / next controls and a visible playback destination | Standard playback grouping and an explicit current input. Playback is disabled on inputs that do not support it. Song metadata and seeking are unavailable in the verified protocol. |

[Apple's button guidance](https://developer.apple.com/design/human-interface-guidelines/buttons) also informs clear labels, consistent states, and visible progress. Control and Remote use a segmented switch and preserve the user's choice without changing the connection.

## 5. What breaks for low context, zero technical experience, or bad Wi-Fi?

- **Low context:** first launch offers Connect soundbar and a clearly labeled Choose soundbar recovery action. No Bluetooth addresses, developer flags, port setup, or protocol terms are required. Help explains why phone Bluetooth may need to be off and why audio pairing is separate.
- **Zero technical experience:** download and double-click the executable. The browser opens automatically. Forget soundbar and the reconnect preference are in device details. The notification-area menu provides Open and Exit.
- **Bad Wi-Fi / no internet:** local controls keep working once downloaded. Bluetooth range and a competing phone connection are the relevant failure modes.
- **Keyboard and screen readers:** real buttons and ranges, programmatic labels, pressed/checked states, visible focus, live feedback, modal focus containment, Escape dismissal, and focus restoration. Selected input has a checkmark as well as color.
- **Limited space or motion sensitivity:** both views are checked at 1280x720 and 1024x640 without page scrolling; phone layouts avoid horizontal overflow. Reduced-motion preferences are respected. Browser zoom may introduce vertical scrolling to preserve readable controls.

## Visual polish choices

The selected references from the requested [UI polish pack](https://aiuxplayground.com/prompts/for-ui-polish) were [Add taste](https://aiuxplayground.com/prompts/add-taste-to-my-design), [Unslop my UI](https://aiuxplayground.com/prompts/unslop-my-ui), and [Polish frontend UI](https://aiuxplayground.com/prompts/polish-frontend-ui). Their relevant checks were choosing one product-specific direction, removing generic decoration, setting a clear type hierarchy, and resolving responsive spacing before adding motion.

The direction is a studio control desk: warm porcelain or charcoal surfaces, a copper interaction color, instrument-style volume readout, and source colors tied to the physical soundbar's input LEDs. A flat background replaces the purple gradient. Native Segoe labels favor Windows readability, while Bahnschrift distinguishes the hardware readouts. Motion is limited to brief feedback on hover, focus, and button presses; reduced motion disables transitions.

The main tradeoff is density. Larger windows gain spacing and profile captions. Shorter laptop windows tighten automatically. Compact additionally narrows the panel and removes secondary profile captions while preserving controls. Phone layouts keep related settings in two columns rather than adding a long stack; at very narrow widths or high zoom, scrolling remains available so content is not clipped.

## Evidence and limits

The browser suite checks permitted-device restoration without a new picker, a failed initial connection, dropped-link recovery, preference changes, forgetting during a reconnect, revoked permissions, host failure, keyboard recovery, and axe accessibility rules on both views, both densities, and device details. Existing tests cover control packets, missing reports, preview isolation, handset behavior, and responsive layouts.

Python tests check loopback file isolation, security headers, app reuse, the dedicated browser profile, the permission feature argument, and browser fallback. The launcher exposes no HTTP soundbar control API. The packaged executable has a self-test for its bundled runtime, tray dependencies, and local assets. Physical verification and its scope are recorded in [HARDWARE-TEST.md](HARDWARE-TEST.md).

Remaining gaps: a code-signing certificate, testing on additional Windows laptops and S55H firmware variants, and usability sessions with people unfamiliar with Bluetooth. Automated accessibility checks cover a useful subset and do not establish complete WCAG conformance.

## Appearance follow-up

The researched award references and their specific application are recorded in [DESIGN.md](../DESIGN.md#award-winning-references). This keeps the existing UI polish guidance and hardware-control direction while replacing the blue steel palette.

- **Drop-off:** a visible Appearance selector works before connecting. System is the default; no appearance setup step is required.
- **Assumptions:** some people prefer a light workspace, some use the app in a dim room, and some want an explicit choice independent of Windows. All three are supported.
- **Edge cases:** system appearance changes while open, a saved override after restarting, and blocked/cleared storage have explicit behavior. Appearance changes preserve view, density, and current control state.
- **Familiarity:** a standard System/Light/Dark selector uses native selection and keyboard behavior. It belongs with secondary preferences rather than displacing source or volume.
- **Low context/offline:** the label is visible, the choice takes effect immediately, and assets/preferences stay local. No account, network request, or reconnect is involved.

Browser checks cover preference persistence, live system changes, explicit overrides, cross-window synchronization, blocked/invalid storage, state preservation, accessible dialogs, and both appearances in both views and densities. The no-overflow viewport checks run in both palettes. Automated accessibility checks still do not replace user testing.

## Audio front-panel redesign (0.4.0)

The user's visual review found that the prior version still looked generic despite the theme work. The main issues were repeated rounded boxes, too many boundaries, equal weight for all settings, and no memorable relationship between volume/input/mode. This pass changes the composition rather than recoloring the old grid.

- **Drop-off:** the primary readout combines the three things a listener needs to check. Volume is directly below it, followed by inputs and modes. Tone, effects, and profiles are quieter secondary adjustments.
- **Assumptions:** an audio controller needs neither track metadata nor a moving meter to feel like audio equipment. The UI displays only reported state; it does not invent playback data. Existing accessible source/effect descriptions remain available without repetitive visible captions.
- **Edge cases:** unknown/disconnected state clears the readout, mute has an explicit visible indicator, and small windows reorganize controls without clipping them. The manual picker recovery route remains available during connection attempts.
- **Familiarity:** a front-panel readout, connector selectors, volume fader, mode selection dots, and neutral effect switches provide distinct interactions with familiar audio meanings. The physical handset remains available as an alternate view.
- **Low context/offline:** inputs retain visible names alongside icons; range values remain explicit; appearance/density/view changes stay local. This redesign does not introduce any network dependency or change the Bluetooth transport.

The old porcelain/copper palette description above records the earlier pass. DESIGN.md is the current implementation reference. Light now uses white/cool-gray surfaces and Dark uses neutral graphite; amber belongs primarily to the reported volume in the shared dark instrument readout.

## Readability and icons follow-up (0.5.0)

1. Drop-off: primary controls have larger labels/targets and consistent icons. The current input and mode use the same icons in the readout. Unknown source state is explicit.
2. Assumptions: users may want a narrow phone presentation on a wide laptop. Compact now selects that presentation rather than only reducing padding. Sound options and calibration terms have explanations available on demand.
3. Edge cases: opening a settings panel sends no commands; changing density preserves the connection and reported values; resizing returns the same controls to their desktop location and restores keyboard focus. Pending or unconfirmed writes remain visible in the active control dialog.
4. Familiarity: icon-plus-label navigation, larger transport controls, neutral-center tone sliders, and native focused settings panels provide familiar audio interactions. The physical handset is retained.
5. Low context/offline: all selected vector icons and fonts are local. Empty profiles explain setup in TCL Home. Short Compact windows scroll naturally rather than shrinking controls. Test the actual small-window experience; a zero scanner score is not a design-quality verdict.

## Windows interaction follow-up (0.6.0)

1. Drop-off: Compact now changes the actual app window, switches restore its previous size, and tone resets avoid fiddling with a slider to find zero. Try demo is named and explained as simulation.
2. Assumptions: narrowing the page did not meet the user's expectation of a smaller window. Browser tabs cannot offer the same native window control, so that distinction is explicit.
3. Edge cases: delayed writes preserve contrast and keyboard focus; unsuccessful window sizing reports the problem while keeping the page usable; saved placement survives launcher restarts and Compact stays within the current monitor's work area.
4. Familiarity: Windows Settings supplies the neutral palette and blue state accent. Segmented selections glide; switch hover stays on its track. Physical Remote, Light/Dark/System, visible names, and confirmed values remain available.
5. Low context/offline: Reset controls say which tone returns to zero, Demo never controls hardware, and window resizing needs no network. The connection/command transport remains unchanged.

## Native stable release review

1. **Where will users drop off?** The Windows download now opens its native controls directly. Browser installation, a localhost page, and browser permission prompts are removed from this path. Connect is the primary action; its small arrow keeps Select soundbar available for recovery.
2. **Which assumptions need to stay explicit?** Audio pairing is separate from BLE control. Windows media sessions do not expose every player or browser tab. Startup and automatic reconnection remain opt-in. The app retains its preview preferences rather than forcing setup again.
3. **Three edge cases.** A disconnect clears live controls and never replays old commands. A changed media session cannot open/control an unrelated player. Shorter screens scroll instead of clipping readable controls; selection motion respects the Windows animation preference. Both palettes and views are checked in the native suite.
4. **Three familiar-app checks.** Windows Settings informs the neutral surfaces and blue accent. Spotify informs the single Now Playing activation target with separate playback actions. G-Helper informs the bottom-right compact window and persistent tray session. Native X/minimize, reopen, second-launch handoff, and explicit Exit now have packaged-process coverage as well as real-device checks.
5. **Low context, no technical experience, or bad Wi-Fi?** Users run one self-contained EXE. Named recovery, icon labels/tooltips, keyboard access, and the settings/help dialogs remain available. Runtime assets, Bluetooth, and local media metadata work without Wi-Fi. Device discovery and the unsigned download remain the practical setup limits.

The README now shows native Controls/Remote in both themes. Real-device close/reopen and reconnect results are recorded in [HARDWARE-TEST.md](HARDWARE-TEST.md). This remains an engineering/design review rather than a first-time-user study.
