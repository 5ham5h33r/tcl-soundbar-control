# Soundbar Control design

This file governs the interface for the TCL S55H controller. Use the implemented components and values in [public/style.css](public/style.css), [public/index.html](public/index.html), and [public/layout.js](public/layout.js). Keep protocol behavior and confirmed device state separate from visual decisions.

## Direction and purpose

**Studio control desk.** Help a person change the soundbar's input or sound settings quickly from their laptop. Warm porcelain or charcoal surfaces, a prominent instrument-style volume readout, and a recognizable handset fit an audio device better than a marketing page. The interface should feel calm, precise, and usable while listening.

| Design dial      | Value  | Reason                                                                                           |
| ---------------- | ------ | ------------------------------------------------------------------------------------------------ |
| Visual variance  | 3 / 10 | Stable groups and alignment make frequently used controls easy to find.                          |
| Motion intensity | 2 / 10 | Immediate interaction feedback is useful; decorative movement distracts from control.            |
| Auto density     | 5 / 10 | Give larger windows breathing room and condense shorter windows. Compact is deliberately denser. |

The signature is the **hardware control language**: a large reported volume value, restrained input indicators, and the S55H handset's recognizable button arrangement. Keep other surfaces quiet so these controls establish the identity.

## Palette and appearance

**Porcelain / charcoal / copper.** Warm neutral surfaces separate the hardware controls from the page. Copper is the sole interaction accent. Avoid tinting every surface with the accent.

| Role / token                     | Light     | Dark      |
| -------------------------------- | --------- | --------- |
| Page `--bg`                      | `#f2f0eb` | `#171917` |
| Panel `--surface`                | `#fffefa` | `#222521` |
| Inset `--inset`                  | `#f6f4ef` | `#1c1f1c` |
| Divider `--border`               | `#d7d3ca` | `#464b44` |
| Main text `--text`               | `#272722` | `#f3f2e9` |
| Supporting text `--muted`        | `#68665e` | `#b8bcb1` |
| Accent `--accent`                | `#b14b28` | `#f2ac79` |
| On accent `--on-accent`          | `#fffdf9` | `#302014` |
| Selection `--selected`           | `#f7e5d5` | `#453529` |
| Selected text `--selected-text`  | `#773515` | `#ffdfc2` |
| Control border `--button-border` | `#8f8c82` | `#757d6f` |
| Keyboard focus `--focus`         | `#a6401c` | `#ffc398` |

All application colors resolve through semantic tokens in `public/style.css`, including buttons, switches, source selection, dialogs, logs, errors, and preview status. The handset has scoped material colors and stays physically black in both appearances. Keep that exception deliberate. Do not add a dark-only literal to an application component.

**Appearance** sits in the utility bar. Offer System (default), Light, and Dark with visible text. Restore the saved choice before first paint using the local `theme.js`; no inline script or CSP exception is needed. System follows OS changes live. Explicit choices override OS changes, persist locally when storage is available, and synchronize across open windows. Invalid/cleared preferences fall back to System. Display preferences must never touch Bluetooth, live soundbar state, view, or density. Swap palettes without crossfading text through unreadable states. Native controls and browser chrome use the resolved color scheme.

Active inputs retain the S55H indicator hues: purple HDMI, yellow Optical, green AUX, cyan USB, and blue Bluetooth. Their light-mode text colors are deeper, with pale backgrounds; dark mode uses lighter text over darker backgrounds. Preserve checkmarks and pressed state so selection does not rely on color.

Use 8px button corners, the existing 18px control-panel/dialog corners, and one soft panel shadow. The handset's modeled black material and rounded outline reference the physical object. Do not spread that material treatment across the whole page.

### Award-winning references

These are selective design interpretations, not a copy of the apps or a claim that our interface has won an award:

| Reference and verified award                                                                                                                     | Principle used here                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Flighty, Apple Design Award 2023, Interaction](https://developer.apple.com/design/awards/2023/)                                                 | Glanceable current state and conventions borrowed from the physical domain. Keep volume, input, and connection easy to read; retain the handset layout.           |
| [Crouton, Apple Design Award 2024, Interaction](https://www.apple.com/newsroom/2024/06/apple-announces-winners-of-the-2024-apple-design-awards/) | Clear, low-effort controls that let someone finish the task and return to what they were doing. Keep appearance secondary, labels familiar, and recovery visible. |
| [Darkroom, Apple Design Award 2020](https://www.apple.com/newsroom/2020/06/apple-honors-eight-developers-with-annual-apple-design-awards/)       | Restrained tool surfaces and precise adjustments for everyday and experienced users. Use neutral panels, consistent sliders, and limited accent color.            |

The porcelain/charcoal/copper palette is our own choice for this audio controller. Do not attribute these exact colors to the reference apps. No third-party app artwork, fonts, or assets are imported.

## Typography and hierarchy

Use local fonts; runtime must not depend on downloaded fonts.

| Element                     | Implemented treatment                                                                          |
| --------------------------- | ---------------------------------------------------------------------------------------------- |
| Device name                 | Bahnschrift / Segoe UI Variable Display fallback, 24px; 21px in Compact                        |
| Volume value                | Same instrument family, tabular numbers, 44px base; 38/32px in shorter windows, 30px on phones |
| Main labels                 | Segoe UI Variable Text / system fallback, 14px base, 13px in short or Compact layouts          |
| Preset and setting controls | 13px base, 12px when condensed                                                                 |
| Secondary captions          | Generally 10px; visually secondary, never a replacement for the main label                     |
| Handset labels              | Preserve the existing physical-button proportions                                              |

The scan order is device/connection, volume, input, then sound settings. Do not add a competing headline, oversized greeting, or promotional paragraph. Keep labels in sentence case.

## Layout and density

- Keep the Controls panel as one grouped surface: volume, five inputs, two settings columns, then playback. Avoid a collection of unrelated cards.
- Auto uses a maximum 1240px shell; Compact uses 1060px. Wider screens gain spacing rather than stretched labels or additional columns.
- Use the existing spacing variables. Base section padding is `clamp(14px, 2svh, 22px)` vertically and 24px horizontally; Compact reduces these through its own variables.
- Adapt to window height as well as width. Height rules at 760px and 680px preserve laptop fit; larger windows can enlarge the handset and spacing.
- Width adjustments at 1000px and 800px reduce chrome. At 580px, retain related settings in two columns and place handset/readouts side by side. Below 350px, allow a simpler vertical flow.
- Controls/Remote choose presentation; Compact chooses density. Neither may change the soundbar connection or sound settings. Remember both choices independently.
- Show input and effect descriptions where space allows. Condensed layouts remove secondary visual detail before shrinking main labels. Source descriptions remain available to assistive technology.
- Keep help, connection preferences, and logs in dialogs. Preserve natural scrolling for unusually small windows and browser zoom; never hide overflowing controls to manufacture a fit.

The verified no-overflow cases are 1280x720, 1024x640, 1920x1080, and 390x844 in both views and densities. These are acceptance cases, not a promise that every possible window fits without scrolling.

## Icons and components

Use original, consistent line icons from the SVG sprite. Their jobs are recognition and explanation:

- Inputs depict their actual connector or audio route; descriptions distinguish TV, digital, analog, local, and wireless audio.
- Presets use faders, film, music, microphone, controller, and trophy symbols. Retain visible names.
- Effects use moon, spatial, speech, and virtual-audio cues. Supporting captions describe purpose without promising unverified acoustic results.
- Low- and high-frequency waveforms distinguish Bass and Treble. Numeric ranges remain explicit.
- Power, mute, and playback retain familiar symbols and accessible names.

Treat these SVGs as decorative when visible text already labels the action. Do not insert extra illustrations, logo-like badges, or repeated icons just to fill space. Do not copy TCL artwork or imply official affiliation.

Retain the physical remote's button groups and shared reported state. Keep unavailable LED control visibly unavailable rather than inventing a command.

## Connection and feedback

First launch uses the manual Bluetooth picker. Automatic reconnection is optional. **Choose soundbar** is a visible recovery action beside connection feedback, outside the live status region.

Do not disable that recovery action because GATT setup or an automatic retry is pending. It may be disabled while the operating system's chooser is already open or the local host has stopped. Make cancellation, connection progress, and errors explicit.

Selected settings follow device reports. On connection loss, clear stale values and disable sound controls. Do not replay old setting changes after reconnecting. Preview must remain clearly marked and must not send hardware commands.

Use plain actions and recovery language: Choose soundbar, Reconnect, Forget soundbar. Explain what to try next when a device is unavailable. Do not expose Bluetooth addresses, protocol codes, or browser flags in the everyday flow.

## Motion

Keep the existing 140ms color/border/shadow feedback. A handset key can move down 1px to acknowledge a press. Avoid bounce, elastic motion, hover scaling, entrance choreography, looping glow, and decorative blur.

Honor `prefers-reduced-motion` by disabling transitions and animation. Check readable text contrast throughout transitions, not only in their final states.

## Accessibility acceptance

- Use real buttons, switches, labeled ranges, and outputs. Preserve pressed/checked state and the visible label in the accessible name.
- Keep decorative SVGs hidden from assistive technology.
- Keep keyboard focus visible. Dialogs must contain focus, support Escape, and return focus to the opener.
- Keep state announcements concise and avoid repeatedly announcing unchanged polling results.
- Maintain at least 4.5:1 normal-text contrast and a 3:1 intent for meaningful control boundaries/icons. Validate active, inactive, disabled, focus, and transition states.
- Keep controls operable by keyboard and pointer. The switch hit area extends beyond its visual track; do not reduce it.
- Run the relevant browser checks after UI changes. Passing axe checks does not establish full accessibility conformance.

## Evidence and current assessment

The polish pass removed four observed problems: the generic purple page gradient, text-only preset/effect recognition, the missing visible recovery action during connection retries, and a 4.06:1 segmented-label contrast state during selection transitions.

Current desktop and phone previews have one hierarchy. Input descriptions explain routes; effect captions remain secondary. The phone layout drops those captions and keeps icons with visible names. No extra cards, decorative images, or motion loops are needed.

The targeted layout suite passes five checks covering the recovery action during pending connection, density persistence, shared preview state, viewport fit, and axe checks in both views/densities and both appearances. The separate screenshot audit covers all 16 viewport/view/density combinations listed above. [The five-question UX review](docs/UX-REVIEW.md) records the broader reasoning; [hardware verification](docs/HARDWARE-TEST.md) records physical evidence separately.

Remaining limitations are real: Windows Bluetooth discovery can still fail, very narrow/zoomed layouts can scroll, compact phone labels need first-time-user readability testing, and automated accessibility checks do not replace screen-reader/user testing. New room calibration, firmware updates, and TCL account workflows remain in TCL Home. Do not present them as working local features.

## Standing review rules

Before changing a screen, identify its task, reuse these tokens/components, and check its actual state data. Review both Light and Dark appearances, including System behavior. After changing it, inspect both views and densities, one large and one phone window, keyboard recovery, selected-state contrast, and the manual connection escape route.

Reject purple/indigo page gradients, a new accent for every section, nested feature-card grids, decorative glass, enormous headings, marketing copy, icon-only replacements for unfamiliar actions, and hidden overflow. Do not change soundbar behavior for a visual redesign.

This file applies the requested [UI polish pack](https://aiuxplayground.com/prompts/for-ui-polish), particularly its [taste](https://aiuxplayground.com/prompts/add-taste-to-my-design), [editing](https://aiuxplayground.com/prompts/unslop-my-ui), [frontend polish](https://aiuxplayground.com/prompts/polish-frontend-ui), and [standing design rules](https://aiuxplayground.com/prompts/create-design-md) guidance to this specific controller. It records the implemented design; it is not a copied prompt or a claim of affiliation with Apple, Google, or TCL.
