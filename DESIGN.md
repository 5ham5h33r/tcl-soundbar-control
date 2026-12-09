# Soundbar Control design

This file governs `public/index.html`, `public/style.css`, `public/layout.js`, and the display-only parts of `public/app.js`. Device behavior and confirmed reports are independent of visual decisions.

## Direction

**Amplifier front panel.** Help someone see what the S55H is doing and adjust their listening quickly. The signature is one instrument readout containing the reported volume, input, and sound mode. Keep everything around it quieter. The physical remote is an alternate presentation of the same state.

| Design dial     | Value  | Reason                                                                                                    |
| --------------- | ------ | --------------------------------------------------------------------------------------------------------- |
| Visual variance | 4 / 10 | Distinct control types and an asymmetric primary/secondary composition, with a stable scan path.          |
| Motion          | 2 / 10 | Brief selection and state feedback; no decorative movement.                                               |
| Auto density    | 5 / 10 | A spacious instrument on larger windows, sensible condensation on laptops, a separate Compact preference. |

The hierarchy is current listening state, volume adjustment, input selection, sound mode, then tone/effects/profiles. Do not give every setting its own card or equal visual weight.

## Palette and appearance

Use Windows Settings as the palette reference, following the user's supplied screenshot and [Microsoft's color guidance](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/color). Use neutral surfaces and one restrained blue accent rather than the previous copper/blue-gray scheme. These are bundled app colors, not a promise to read the user's custom Windows accent.

| Token        | Light     | Dark      |
| ------------ | --------- | --------- |
| `--bg`       | `#f3f3f3` | `#202020` |
| `--surface`  | `#fbfbfb` | `#2b2b2b` |
| `--inset`    | `#f6f6f6` | `#272727` |
| `--border`   | `#d7d7d7` | `#404040` |
| `--text`     | `#1a1a1a` | `#f5f5f5` |
| `--muted`    | `#5f5f5f` | `#c5c5c5` |
| `--accent`   | `#0067c0` | `#60cdff` |
| `--selected` | `#ffffff` | `#3b3b3b` |

The current-state readout follows the appearance: light gray in Light, charcoal in Dark. Volume uses the blue accent. Keep most labels and icons neutral. Source selection now uses the same accent rather than five different LED colors. The handset alone retains its physical remote material colors and original key arrangement.

Appearance offers System (default), Light, and Dark. Restore it before first paint; explicit choices persist and synchronize across windows. System follows OS light/dark preference. Preserve contrast and avoid fading through low-contrast intermediate palettes.

## Composition

- The main Controls surface has a broad listening panel and a narrower sound-adjustment column. Use background and space to distinguish them, without repeated borders or individual cards.
- Group volume, input, and mode inside one instrument readout. The number is intentionally large; page titles remain modest. Readouts represent confirmed device state only.
- Put the volume slider immediately below the readout with actual minus/plus buttons. Do not draw a fake rotary control or an animated meter without a corresponding interaction or real signal data.
- Keep mute and power visually subordinate to volume. Show Muted in the readout when the existing reported mute state is active.
- Inputs use recognizable connector icons, visible labels, and an underline. Sound modes use outline icons and names. These controls should not share the same boxed treatment.
- Tone uses sliders and numeric values. Effects use larger switches with clear labels and a blue on-state. Saved profiles open from a clearly labeled button in the adjustment column.
- Source descriptions and effect explanations remain available to assistive technology; use the sound-options help panel for fuller explanations. Unavailable profiles keep their accessible labels and title explanations.
- Integrate connection status with device identity. Keep Controls/Remote and Compact grouped separately from the connection action. Preserve Choose soundbar as a plain recovery action while connecting or retrying.
- Keep help, diagnostics, demo, and appearance in the utility area. Do not introduce a second settings dashboard.

Use a 1280px maximum shell. Compact selects the phone layout with a 430px maximum shell. In the Windows app it also resizes the actual app window to the measured G-Helper footprint described below, bounded by the monitor work area. Leaving Compact restores the prior placement, including maximized state. Keep this independent of Bluetooth and do not reload the page. Browser tabs only change page layout. Auto expands the instrument and spacing on large windows. Short laptop windows tighten padding before shrinking labels. At narrow container widths and in Compact, Sound settings opens the tone/effects controls in a focused dialog. Inputs remain five recognizable choices; modes use two rows of three on phones. The handset sits beside direct readouts until the window becomes too narrow.

Do not hide overflowing content to make a screenshot fit. Preserve normal scrolling at high zoom or unusual sizes. Auto acceptance viewports are 1280x720, 1024x640, and 390x844 in both views and appearances. Compact preserves its phone presentation with no horizontal overflow and allows vertical scrolling in short windows. Inspect 1920x1080 as the large-window case.

## Typography and components

Use local fonts. Bahnschrift gives the instrument number and input their audio-equipment character; Segoe UI Variable Text handles ordinary controls. The volume number uses 64px normally, 52px in short desktop windows, and 56px in the phone presentation. Keep tabular numerals. Essential control labels are 13-15px, with a 16px body base and 12-13px secondary text. Do not trade readability for fitting every setting on one screen.

Use Lucide 1.88.0 outline SVGs with a consistent 24px viewBox and 1.8px stroke. Standard action icons are 22px; supporting icons are 18px. The model-specific optical connector and handset glyph are original outlines following the same visual style. Source, mode, effects, navigation, Compact, profiles, utilities, and current-state readouts all have visible icons. Keep labels; decorative icons are aria-hidden. Preserve the physical remote's original button arrangement.

Main audio controls, navigation, and settings dialogs use 44px targets. The scaled physical handset retains smaller hardware-shaped keys for fidelity, with larger companion controls and the Controls view available. Do not claim that every handset key meets a 44px native-app target.

The input and sound-mode readout icons follow the same confirmed values as their labels. Disconnected input says Not connected; a connected bar with no source report says Waiting for input. Do not label unknown state No input.

Bass and treble have a neutral tick and fill outward from the midpoint. The numeric input ranges and all command values remain unchanged.

Saved AI Sonic profiles open in a focused dialog with readable labels, status captions, and selected state. Empty slots say Not configured; unknown slots say Waiting for device or Connect to check. Explain setup in TCL Home. Sound-option explanations open from the Effects info button.

On narrow containers and in Compact, Tone/Effects, including independent reset-to-0 controls, move into Sound settings. Keep the same control nodes and handlers when reparenting. On wider layouts they return to the side column. Native dialogs support Escape, focus containment, and focus restoration. Remote input choices open in their own dialog so the companion controls stay readable.

Compact intentionally matches the phone layout, including progressive disclosure. Short windows may scroll vertically; never shrink the controls or clip the page to avoid that. Auto retains the no-scroll target for the documented laptop/phone sizes. Use container size, not viewport width alone, to choose presentation.

Feedback appears near the main controls and inside active control dialogs. Routine setting changes stay quiet: use the control busy state while pending, clear feedback on a matching device report, and retain failure and missing-response warnings. Slider thumbs and their numeric outputs keep the requested value while dragging or awaiting a matching report, explicitly marked busy; other readouts remain based on device reports. Restore reported values on failure, timeout or disconnect. Continue using the existing confirmed-state and pending-message logic; presentation changes must not alter command timing, retries, or selection confirmation.

## Connection and state boundaries

Visual work must not alter the Bluetooth transport, protocol, remembered-device behavior, connection functions, or command handlers. Keep those files unchanged in a presentation-only PR. Display bindings may read the same already-confirmed state as other readouts.

- Manual connection remains the default and automatic reconnection remains optional. Connect reuses an already saved, permitted device regardless of that preference. Choose soundbar explicitly opens the picker; first use or a missing permission still needs selection.
- Choose soundbar must remain reachable during pending GATT setup or retries. Only the native chooser already being open or a stopped local host can disable it.
- A write completing does not confirm a setting. Selected values follow reports.
- Connection loss clears live values and disables controls. Never replay old setting changes after reconnecting.
- Demo is visibly marked and never sends hardware commands. Do not show invented track metadata, codec indicators, sound levels, or activity animations.
- New room calibration, firmware updates, and TCL account workflows still use TCL Home.

## Accessibility and motion

Use real buttons, switches, ranges, labels, and outputs. Keep pressed/checked states, visible focus, dialog focus containment, Escape dismissal, and focus restoration. Preserve visible names in accessible names. Decorative SVGs stay hidden from assistive technology.

Maintain at least 4.5:1 normal-text contrast and a 3:1 intent for meaningful control boundaries/icons. Review both palettes, selected/unselected/disabled states, keyboard access, and state transitions. Enlarged switch hit areas extend beyond the drawn track.

Use brief 140ms background/border feedback and the handset's existing 1px press. Segmented selections use one shared surface moving over 200ms; sound-mode selection moves only after a confirmed report. In reduced motion it updates immediately. Switch hover/focus belongs to the 40x22 track, never the entire 44px transparent hit area. Avoid bounce, hover scaling, entrance choreography, looping glows, and decorative blur. Respect reduced motion. Automated axe checks are a useful subset of accessibility validation, not a claim of full conformance.

## References and review

This implements the requested [UI polish pack](https://aiuxplayground.com/prompts/for-ui-polish), especially [editing](https://aiuxplayground.com/prompts/unslop-my-ui), [frontend polish](https://aiuxplayground.com/prompts/polish-frontend-ui), and [standing rules](https://aiuxplayground.com/prompts/create-design-md). The review identified uniform rounded boxes, an equal-weight grid, too many borders, and a weak relationship between volume/input/mode as the main problems. Changing the palette alone did not address them.

Selective award-winning references remain:

| Reference                                                                                                                                        | Applied interpretation                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| [Flighty, Apple Design Award 2023, Interaction](https://developer.apple.com/design/awards/2023/)                                                 | Glanceable current state and familiar physical-domain conventions.        |
| [Crouton, Apple Design Award 2024, Interaction](https://www.apple.com/newsroom/2024/06/apple-announces-winners-of-the-2024-apple-design-awards/) | Clear, low-effort controls that let people return to their main activity. |
| [Darkroom, Apple Design Award 2020](https://www.apple.com/newsroom/2020/06/apple-honors-eight-developers-with-annual-apple-design-awards/)       | Restrained tool surfaces and precise adjustments.                         |

These are our interpretations. The layout, palette, and artwork are original to this controller; do not claim an award or affiliation.

Before completing a visual change, inspect both views, both densities, both palettes, and phone/laptop/large-window sizes. Check live/unknown/disconnected state, the manual recovery action, contrast, keyboard recovery, and preservation of control state across display preferences. Run the repository checks. [UX-REVIEW.md](docs/UX-REVIEW.md) applies the user's five questions; [HARDWARE-TEST.md](docs/HARDWARE-TEST.md) records physical evidence separately.

Reject identical feature-card grids, nested tiles, blanket tinted selection boxes, beige-as-premium defaults, muddy green-gray surfaces, purple gradients, fake audio visualizers, promotional copy, and cosmetic changes to Bluetooth behavior.

## Additional user-requested design guardrail

Apply the [vibecoded-design-tells unslop-ui guidance](https://github.com/JCarterJohnson/vibecoded-design-tells/tree/main/skill) alongside the UI polish prompts. Make explicit product choices rather than swapping one fashionable default for another. Use the scanner as a narrow check and inspect hierarchy, overflow, and visual coherence manually. The user permits reasoned exceptions. Record exceptions for audio conventions, accessibility, or local/offline behavior in [DESIGN-AUDIT.md](docs/DESIGN-AUDIT.md); do not add suppression comments just to get a clean score.

## Additional interaction reference (0.5.0)

The user requested the [Snyk UI/UX skills reference](https://snyk.io/articles/top-claude-skills-ui-ux-engineers/#5-ui-ux-pro-max). Applied the linked [UI/UX Pro Max skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/.claude/skills/ui-ux-pro-max/SKILL.md), its interaction/icon checklist, and targeted searches for touch target size, accessible icon controls, and loading feedback. The actual stack remains vanilla HTML/CSS/JavaScript. The search distinguishes native platform targets from WCAG's web minimum; 44px is this app's comfort target for primary controls, not a universal WCAG claim. Existing audio direction and native offline fonts remain deliberate choices.

Lucide's license is included in public/ICONS-LICENSE.txt and the packaged third-party notices. Ship only selected inline vectors, with no icon/font CDN dependency.

## Windows interaction follow-up (0.6.0)

Temporary writes retain readable values, visual contrast, and keyboard focus. Use an accessible temporary lock, block repeat activation while the existing command path is busy, and identify the pending setting locally. Do not dim the whole control surface. Permanent disconnection, unknown state, and unavailable playback/profile choices keep their existing native disabled behavior. Do not fake confirmation or change command serialization/retries.

Bass and Treble each provide a visible reset-arrow/0 shortcut with an explicit accessible name. Reset sends the same existing setting command with value 0 and waits for a report. The demo action says Try demo, explains simulation in its title and Connection help, and is hidden during a real connection.

Native window sizing is a separate loopback UI bridge. It accepts only Compact/Auto with an exact local Origin and a per-launch token. No arbitrary PID, bounds, device commands, or cross-origin requests are accepted. Capture the normal window placement before Compact, persist it through app restarts, and respect monitor scaling and the taskbar work area.

## Tray panel (0.7.0)

Use one left-click on the notification-area wave icon to show or hide the existing browser app window. Anchor its phone-sized responsive presentation at the bottom-right of the primary monitor's work area, with a 12px margin scaled by DPI. Use the measured G-Helper outer-window reference of 821x1415 physical pixels at 192 DPI (200% scaling) for both the tray panel and Compact. Scale the reference by the destination display DPI, recalculate on each opening, and clamp to the work area when space is limited. Account for taskbars on any edge and query DPI after moving between monitors. Keep the window resizable and avoid always-on-top behavior or automatic blur dismissal that could interrupt the Bluetooth picker.

Hiding uses native window visibility, not navigation, reload, disconnect, or a second controls page. Keep startup work off the tray message loop and coalesce clicks while opening. The context menu provides explicit Open, Hide, and Exit. X retains the browser's close behavior; Exit closes the controls and launcher. Windows owns tray icon pinning.

Interaction reference: [G-Helper's tray window behavior](https://github.com/seerge/g-helper/blob/main/app/Program.cs). This implementation uses original Python/Win32 code and the existing browser Bluetooth transport.

## Tray controls fit (0.7.1)

At 375-520px wide and 620-900px high, use a short-window layout. The native G-Helper-sized window has about 398x672 CSS pixels after the Windows frame at 200% scaling. Both Controls and Remote fit without page scrolling in Auto and Compact, in Light and Dark; also verify 380x640 and 410x680. The outer window size and display-DPI behavior stay unchanged.

Reflow the existing header into two rows: identity/connection, then views/Compact/Choose. Keep Choose visibly labeled, enabled during connecting, and separate from the connection button. Use one utility row: Help and device details retain accessible names and gain tooltips while displaying clear 22px icons. Appearance keeps its labeled native selector. Demo remains visible and clearly identified.

Use 13px minimum source/mode labels, 18px minimum control icons, a 48px volume number, and 44px primary targets. Tighten padding and section gaps rather than scaling the page or shrinking the handset. Keep the original 457px physical remote presentation and larger companion controls. Tone/effects/profiles stay available through focused dialogs, using the same control nodes and handlers. Preserve pending feedback, focus, and confirmed state.

Do not hide page overflow or give the main controls a nested scrolling region. Outside this supported height band, at high zoom, or for unusually long errors, allow normal scrolling so content stays reachable. The fitted layout is a presentation change: Bluetooth transport, command handlers, reconnection, and native tray behavior stay untouched.

## Compact action follow-up

Window sizing is a secondary action, separate from the Controls/Remote selection. Show Expand with outward arrows when the native window is small or the phone layout is selected; show Compact with inward arrows otherwise. Use a quiet outlined button, without a pressed state. Browser tabs change page width only. The native Expand action restores a useful prior wide placement or provides a wide default if none exists. Keep the measured Compact/tray dimensions unchanged.

The launcher owns initial native window placement. Restoring a saved page preference on navigation must not issue a native resize request. Explicit window actions may briefly wait for the launcher's own window to register, and must report real failures. Storage synchronization updates page presentation without moving another window.

In the short tray layout, the connection action uses the visible label Connect while preserving its complete accessible name and tooltip. State labels such as Disconnect and Connecting remain explicit. Input icons align along their top edge even when HDMI labels wrap. Keep the fitted layout's existing readable labels and target sizes.

## Compact spacing review

In the tray layout, group connection status, Connect and Choose on the first row, with 12px between actions. Put Controls/Remote and Expand on a separate row spanning the panel, so view and window actions have room. Keep the model heading available to assistive technology but visually omit it in narrow/Compact layouts; the native window title and device details retain identity. Connect stays the primary action and Choose remains a visible manual recovery action.

Anchor the utilities to the bottom using normal layout space, never a fixed overlay. Keep all controls reachable when content grows or the window is short. Hide Try demo in narrow and Compact views. Keep Exit demo visible during simulation so the user cannot become stuck in demo. Wide view retains the demo entry.

## Compact connection and appearance hierarchy

The latest compact review supersedes the earlier always-visible Choose action: keep one connection action in the compact header. Move the original Choose soundbar button into Device & connection details in Compact or at widths up to 520px. Keep its existing handler and enabled state, including during pending connections. Expanded view keeps it next to connection feedback. Move the same node back on resize; keep an open dialog stable until dismissed. Recovery messages identify device settings in the compact presentation.

In Compact or narrow windows, Appearance is a quiet 22px icon inside a 44px target. It opens a native light-dismiss popover with labeled System, Light and Dark choices, current-selection checkmarks, keyboard access, and Escape dismissal. Wide view retains its native selector. Both presentations share the existing preference and keep state synchronized. Neither preference changes nor opening a utility panel should connect, disconnect or write to the soundbar.

Tray hide/show and the app-owned frame both preserve the browser page. X hides to the tray; Exit closes the page and ends its Bluetooth session. Test hide/show on the native tray with simulated Bluetooth separately from physical-device verification.

## Persistent tray window and shorter toolbar

This follow-up supersedes the earlier X-closes-page and exact G-Helper-height rules. The user expects X to hide the controls while keeping Bluetooth connected. An app-owned native frame hosts the existing Chrome/Edge page with the same local profile and origin. X and Alt+F4 hide that frame; explicit Exit disposes both frame and page. Keep the whole browser child so its Bluetooth chooser retains native ownership. Use matching DPI contexts and crop the retained browser frame so there is only one visible title bar. Preserve normal resizing, native focus, and permission recovery.

Sample foreground state when the tray callback arrives. A covered, minimized, hidden, or absent window should be shown on the first click; only a currently active window toggles hidden. Raise it in normal z-order, without always-on-top behavior or global keyboard/mouse hooks.

Compact docks at the bottom-right of the current monitor's work area; tray opening uses the primary monitor. Both use a tight 4-DIP docking margin. Expand restores the previous wide placement. Following the user's permission to remove empty bottom space, the footprint is now 821x1280 physical pixels at 192 DPI, with the original 821px width and a shorter 640-DIP outer height. Scale and clamp it for other displays. Fit both views around 397x604 CSS pixels without reducing readable control sizes. Allow scrolling for long errors, high zoom, and unusually small screens.

Compact has one 48px toolbar row: Controls/Remote, Connect/Disconnect, and an icon-only Expand action with its full accessible name and tooltip. Connection status stays available to assistive technology and device settings; do not spend another row repeating Not connected. Keep bottom utilities anchored without stretching the main controls. Choose soundbar and appearance options remain in their existing secondary surfaces.

## Small-window review: action order, optical balance, and dismissal

The compact toolbar order is Controls/Remote, Expand, then Connect/Disconnect at the right edge. This matches keyboard focus order and keeps the primary connection action at the end. Keep 44px hit areas. The Bluetooth icon's painted shape is narrower than its 20px SVG box: balance the painted icon/label group with 5px leading and 11px trailing padding, and lift the Segoe label by 0.5px. This corrects the observed 2.7px rightward ink offset while retaining a centered layout box. The Remote Power readout says Unknown under its Power label, avoiding the redundant two-line Power unknown caption.

Tray toggle checks sampled window exposure rather than keyboard focus alone. The taskbar can take focus while the panel remains visible; a second click should still hide it. A covered or minimized panel is shown, an exposed panel hides, and X/minimize hide to tray without disposing the browser page. Sample upper client points and the center, away from invisible borders and the tray tooltip; use the existing owned-root checks for browser children and dialogs. Do not introduce global input hooks or force always-on-top behavior.

## Optional Always on top

The explicit tray-menu preference supersedes the earlier prohibition on forcing topmost: the default remains normal window stacking. A checkable Always on top option pins only the app's validated native frame when the user opts in. Apply changes without moving, resizing, revealing or activating the window, without reloading the page, and without touching Bluetooth. Remember the choice locally, apply it when a new frame opens, and preserve it through tray show/hide and Compact/Expand. X/minimize still hide, and Exit still closes the app. Menu failures produce a notification rather than a false success checkmark.

## Windows Now Playing (1.0)

Use the approved code mockup: a quiet artwork/title/artist row directly under volume in Controls, followed by the existing action-row position. Keep Windows media controls separate from Bluetooth: dedicated PC buttons replace the Bluetooth playback strip only while a real Windows session is shown. Do not change the physical handset's source-dependent commands. Identify the player and say On this PC. Use actual Windows metadata only, render it as text, truncate long track/artist names with the full title available, and show a music placeholder when artwork is missing. No decorative meters, fake album data or progress indicators.

Hide the panel when no track is available, in browser-only mode, in Demo, or when Show Now Playing is switched off in device settings. Do not show routine success prose for device connection, setting changes or media commands. Keep errors and missing-response warnings. Use the existing fonts, neutral Windows surfaces, 44px transport targets and readable icons in Light and Dark. Artwork is 44px, secondary player/artist labels 11-12px, and track title 14px.

The native compact window keeps its 821px width at 192 DPI. Height is now 1328px, only 24 DIPs taller than 0.9.0, giving roughly 398x629 CSS pixels at 200%. Maintain no-scroll fits in both themes and views at that content size and at supported laptop sizes, while allowing ordinary scrolling at high zoom, unusually short windows or for long errors. The right-click menu no longer repeats Hide controls; tray click and X/minimize already hide the window.

The muted readout keeps Volume and adds a 14px muted-speaker glyph beside it; never append a second word into the narrow Input column. Pointer clicks suppress the retained focus outline, while keyboard navigation keeps the visible focus ring and current setting selections remain visible. Relative volume/track actions have no verifiable target value: never report a false missing-confirmation warning for them. Actual write failures and missing reports for tracked settings remain distinct.

The Connect action has a narrow split-button dropdown for Select soundbar. Per the owner's requested desktop proportions, its arrow segment is 26px wide and at least 44px high; the primary action and menu item retain their larger targets. Keep this fallback available while Connect is pending, and only disable it when the native chooser is already open or the local host has stopped.

Windows hardware control uses the native GATT backend. The page only renders controls and submits session-bound commands. Show connected state only after native report decoding supplies live source and volume. Keep the existing browser transport for browser-only mode. Native device selection is an in-app dialog; it must not open a browser permission picker. Closing/reloading the page must preserve the process-owned native session.
