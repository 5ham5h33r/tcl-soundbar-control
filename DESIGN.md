# Soundbar Control design

This file governs `public/index.html`, `public/style.css`, `public/layout.js`, and the display-only parts of `public/app.js`. Device behavior and confirmed reports are independent of visual decisions.

## Direction

**Amplifier front panel.** Help someone see what the S55H is doing and adjust their listening quickly. The signature is one dark instrument readout containing the reported volume, input, and sound mode. Keep everything around it quieter. The physical remote is an alternate presentation of the same state.

| Design dial     | Value  | Reason                                                                                                    |
| --------------- | ------ | --------------------------------------------------------------------------------------------------------- |
| Visual variance | 4 / 10 | Distinct control types and an asymmetric primary/secondary composition, with a stable scan path.          |
| Motion          | 2 / 10 | Brief state feedback; no decorative movement.                                                             |
| Auto density    | 5 / 10 | A spacious instrument on larger windows, sensible condensation on laptops, a separate Compact preference. |

The hierarchy is current listening state, volume adjustment, input selection, sound mode, then tone/effects/profiles. Do not give every setting its own card or equal visual weight.

## Palette and appearance

Use semantic tokens in `public/style.css`. These are the main roles:

| Token        | Light     | Dark      |
| ------------ | --------- | --------- |
| `--bg`       | `#eeeff1` | `#191a1d` |
| `--surface`  | `#ffffff` | `#25262a` |
| `--inset`    | `#f6f7f8` | `#202125` |
| `--text`     | `#202124` | `#f0f1f3` |
| `--muted`    | `#60646c` | `#b2b6bf` |
| `--border`   | `#d9dce0` | `#41444a` |
| `--selected` | `#e8ebee` | `#3c3e43` |
| `--focus`    | `#a6401c` | `#ffc398` |

The readout is the same physical material in both appearances: `--display-bg: #171b20`, `--display-text: #f1f3f6`, `--display-muted: #b5becb`, and `--display-volume: #f0b183`. The amber volume number is the main color signature. Links, mute feedback, and keyboard focus can use the existing copper accent; selections and switches otherwise use neutral ink. Avoid spreading amber across every active control.

The handset retains its scoped black material colors. These two physical references are intentional exceptions to theme inversion. Do not add arbitrary dark-only colors elsewhere.

Input hues still correspond to the S55H indicators: purple HDMI, yellow Optical, green AUX, cyan USB, blue Bluetooth. Restrict color to the selected input's connector icon. The underline, text weight, and pressed state identify selection independently of color. Do not fill five tiles with different colors.

Appearance in the utility bar offers System (default), Light, and Dark. Restore the choice before first paint with local `theme.js`. System follows OS changes; explicit choices override them, persist when storage is available, and synchronize across windows. Invalid or cleared storage falls back to System. Swap palettes without fading through low-contrast states. Keep native controls and browser chrome consistent with the resolved appearance.

## Composition

- The main Controls surface has a broad listening panel and a narrower sound-adjustment column. Use background and space to distinguish them, without repeated borders or individual cards.
- Group volume, input, and mode inside one instrument readout. The number is intentionally large; page titles remain modest. Readouts represent confirmed device state only.
- Put the volume slider immediately below the readout with actual minus/plus buttons. Do not draw a fake rotary control or an animated meter without a corresponding interaction or real signal data.
- Keep mute and power visually subordinate to volume. Show Muted in the readout when the existing reported mute state is active.
- Inputs use recognizable connector icons, visible labels, and an underline. Sound modes use simple selection dots and names. These controls should not share the same boxed treatment.
- Tone uses sliders and numeric values. Effects use larger neutral switches with clear labels. Profiles are small, direct choices at the bottom of the adjustment column.
- Source descriptions and effect explanations remain available to assistive technology; do not repeat generic captions visually under every control. Unavailable profiles keep their accessible labels and title explanations.
- Integrate connection status with device identity. Keep Controls/Remote and Compact grouped separately from the connection action. Preserve Choose soundbar as a plain recovery action while connecting or retrying.
- Keep help, diagnostics, preview, and appearance in the utility area. Do not introduce a second settings dashboard.

Use a 1220px maximum shell, 1080px in Compact. Auto expands the instrument and spacing on large windows. Short laptop windows tighten padding before shrinking labels. At 700px and below, place tone/effects below the listening controls, with profiles across the bottom. Inputs remain five recognizable choices; modes use two rows of three on phones. The handset sits beside direct readouts until the window becomes too narrow.

Do not hide overflowing content to make a screenshot fit. Preserve normal scrolling at high zoom or unusual sizes. Acceptance viewports are 1280x720, 1024x640, and 390x844 in both views, densities, and appearances. Inspect 1920x1080 as the large-window case.

## Typography and components

Use local fonts. Bahnschrift gives the instrument number and input their audio-equipment character; Segoe UI Variable Text handles ordinary controls. The volume number scales from 70px on phones through 88px on normal desktops to 108px on larger windows; short and Compact layouts use 74px. Keep tabular numerals.

Control labels are generally 12px on desktops, 11px in smaller layouts. The readout's small uppercase labels are hardware annotations, not a styling rule for all headings. Secondary text should support decisions; remove copy that merely fills empty space.

Use consistent original connector and action SVGs. Do not mechanically put an icon on every setting. The physical handset's button groups and proportions stay recognizable. Keep the unavailable LED control visibly disabled.

## Connection and state boundaries

Visual work must not alter the Bluetooth transport, protocol, remembered-device behavior, connection functions, or command handlers. Keep those files unchanged in a presentation-only PR. Display bindings may read the same already-confirmed state as other readouts.

- Manual selection remains the default and automatic reconnection remains optional.
- Choose soundbar must remain reachable during pending GATT setup or retries. Only the native chooser already being open or a stopped local host can disable it.
- A write completing does not confirm a setting. Selected values follow reports.
- Connection loss clears live values and disables controls. Never replay old setting changes after reconnecting.
- Preview is visibly marked and never sends hardware commands. Do not show invented track metadata, codec indicators, sound levels, or activity animations.
- New room calibration, firmware updates, and TCL account workflows still use TCL Home.

## Accessibility and motion

Use real buttons, switches, ranges, labels, and outputs. Keep pressed/checked states, visible focus, dialog focus containment, Escape dismissal, and focus restoration. Preserve visible names in accessible names. Decorative SVGs stay hidden from assistive technology.

Maintain at least 4.5:1 normal-text contrast and a 3:1 intent for meaningful control boundaries/icons. Review both palettes, selected/unselected/disabled states, keyboard access, and state transitions. Enlarged switch hit areas extend beyond the drawn track.

Use brief 140ms background/border feedback and the handset's existing 1px press. Avoid bounce, hover scaling, entrance choreography, looping glows, and decorative blur. Respect reduced motion. Automated axe checks are a useful subset of accessibility validation, not a claim of full conformance.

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
