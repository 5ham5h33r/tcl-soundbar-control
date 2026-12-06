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
| `--surface`  | `#ffffff` | `#292b30` |
| `--inset`    | `#f6f7f8` | `#222429` |
| `--text`     | `#202124` | `#f0f1f3` |
| `--muted`    | `#60646c` | `#b2b6bf` |
| `--border`   | `#d9dce0` | `#4d515a` |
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
- Inputs use recognizable connector icons, visible labels, and an underline. Sound modes use outline icons and names. These controls should not share the same boxed treatment.
- Tone uses sliders and numeric values. Effects use larger neutral switches with clear labels. Saved profiles open from a clearly labeled button in the adjustment column.
- Source descriptions and effect explanations remain available to assistive technology; use the sound-options help panel for fuller explanations. Unavailable profiles keep their accessible labels and title explanations.
- Integrate connection status with device identity. Keep Controls/Remote and Compact grouped separately from the connection action. Preserve Choose soundbar as a plain recovery action while connecting or retrying.
- Keep help, diagnostics, preview, and appearance in the utility area. Do not introduce a second settings dashboard.

Use a 1280px maximum shell. Compact explicitly selects the phone-style single-column presentation with a 430px maximum shell, independent of the desktop window width. Auto expands the instrument and spacing on large windows. Short laptop windows tighten padding before shrinking labels. At narrow container widths and in Compact, Sound settings opens the tone/effects controls in a focused dialog. Inputs remain five recognizable choices; modes use two rows of three on phones. The handset sits beside direct readouts until the window becomes too narrow.

Do not hide overflowing content to make a screenshot fit. Preserve normal scrolling at high zoom or unusual sizes. Auto acceptance viewports are 1280x720, 1024x640, and 390x844 in both views and appearances. Compact preserves its phone presentation with no horizontal overflow and allows vertical scrolling in short windows. Inspect 1920x1080 as the large-window case.

## Typography and components

Use local fonts. Bahnschrift gives the instrument number and input their audio-equipment character; Segoe UI Variable Text handles ordinary controls. The volume number uses 64px normally, 52px in short desktop windows, and 56px in the phone presentation. Keep tabular numerals. Essential control labels are 13-15px, with a 16px body base and 12-13px secondary text. Do not trade readability for fitting every setting on one screen.

Use Lucide 1.88.0 outline SVGs with a consistent 24px viewBox and 1.8px stroke. Standard action icons are 22px; supporting icons are 18px. The model-specific optical connector and handset glyph are original outlines following the same visual style. Source, mode, effects, navigation, Compact, profiles, utilities, and current-state readouts all have visible icons. Keep labels; decorative icons are aria-hidden. Preserve the physical remote's original button arrangement.

Main audio controls, navigation, and settings dialogs use 44px targets. The scaled physical handset retains smaller hardware-shaped keys for fidelity, with larger companion controls and the Controls view available. Do not claim that every handset key meets a 44px native-app target.

The input and sound-mode readout icons follow the same confirmed values as their labels. Disconnected input says Not connected; a connected bar with no source report says Waiting for input. Do not label unknown state No input.

Bass and treble have a neutral tick and fill outward from the midpoint. The numeric input ranges and all command values remain unchanged.

Saved AI Sonic profiles open in a focused dialog with readable labels, status captions, and selected state. Empty slots say Not configured; unknown slots say Waiting for device or Connect to check. Explain setup in TCL Home. Sound-option explanations open from the Effects info button.

On narrow containers and in Compact, Tone/Effects move into Sound settings. Keep the same control nodes and handlers when reparenting. On wider layouts they return to the side column. Native dialogs support Escape, focus containment, and focus restoration. Remote input choices open in their own dialog so the companion controls stay readable.

Compact intentionally matches the phone layout, including progressive disclosure. Short windows may scroll vertically; never shrink the controls or clip the page to avoid that. Auto retains the no-scroll target for the documented laptop/phone sizes. Use container size, not viewport width alone, to choose presentation.

Feedback appears near the main controls and inside active control dialogs. Continue using the existing confirmed-state and pending-message logic; presentation changes must not alter command timing, retries, or selection confirmation.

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

## Additional interaction reference (0.5.0)

The user requested the [Snyk UI/UX skills reference](https://snyk.io/articles/top-claude-skills-ui-ux-engineers/#5-ui-ux-pro-max). Applied the linked [UI/UX Pro Max skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/.claude/skills/ui-ux-pro-max/SKILL.md), its interaction/icon checklist, and targeted searches for touch target size, accessible icon controls, and loading feedback. The actual stack remains vanilla HTML/CSS/JavaScript. The search distinguishes native platform targets from WCAG's web minimum; 44px is this app's comfort target for primary controls, not a universal WCAG claim. Existing audio direction and native offline fonts remain deliberate choices.

Lucide's license is included in public/ICONS-LICENSE.txt and the packaged third-party notices. Ship only selected inline vectors, with no icon/font CDN dependency.
