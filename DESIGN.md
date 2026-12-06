# Soundbar Control design

This file governs the interface for the TCL S55H controller. Use the implemented components and values in [public/style.css](public/style.css), [public/index.html](public/index.html), and [public/layout.js](public/layout.js). Keep protocol behavior and confirmed device state separate from visual decisions.

## Direction and purpose

**Studio control desk.** Help a person change the soundbar's input or sound settings quickly from their laptop. Blue steel surfaces, a prominent instrument-style volume readout, and a recognizable handset fit an audio device better than a marketing page. The interface should feel calm, precise, and usable while listening.

| Design dial      | Value  | Reason                                                                                           |
| ---------------- | ------ | ------------------------------------------------------------------------------------------------ |
| Visual variance  | 3 / 10 | Stable groups and alignment make frequently used controls easy to find.                          |
| Motion intensity | 2 / 10 | Immediate interaction feedback is useful; decorative movement distracts from control.            |
| Auto density     | 5 / 10 | Give larger windows breathing room and condense shorter windows. Compact is deliberately denser. |

The signature is the **hardware control language**: a large reported volume value, restrained input indicators, and the S55H handset's recognizable button arrangement. Keep other surfaces quiet so these controls establish the identity.

## Palette

Use these actual CSS tokens. Add a token only when a new role is needed; do not invent a slightly different blue for each component.

| Role / token     | Value     | Use                                                  |
| ---------------- | --------- | ---------------------------------------------------- |
| `--bg`           | `#101923` | Flat page background                                 |
| `--surface`      | `#1d2b38` | Main control panel, remote readouts, dialogs         |
| `--inset`        | `#192531` | Playback strip                                       |
| `--border`       | `#3b4b5b` | Group boundaries                                     |
| `--text`         | `#f1f5f8` | Main labels and values                               |
| `--muted`        | `#b0bfcc` | Supporting information                               |
| `--accent`       | `#a7d3fa` | Primary action, sliders, enabled effects             |
| `--selected`     | `#304e68` | Selected presets and layout choices                  |
| Segmented labels | `#c4d3de` | Readable even while selection backgrounds transition |
| Focus outline    | `#c5e6ff` | Keyboard focus                                       |

Active input colors follow the S55H's input indicators: HDMI purple `#c7a4ff`, Optical yellow `#edcd83`, AUX green `#9bd9bc`, USB cyan `#89d7e3`, Bluetooth blue `#a0bfff`. Reserve these for input state, with the corresponding dark backgrounds already defined in CSS. Keep the checkmark and pressed state; color alone must not carry selection.

Use 8px button corners, the existing 18px control-panel/dialog corners, and one soft panel shadow. The handset's modeled black material and rounded outline are deliberate references to the physical object. Do not spread that material treatment across the whole page.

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

The targeted layout suite passes five checks covering the recovery action during pending connection, density persistence, shared preview state, viewport fit, and axe checks in both views/densities. The separate screenshot audit covers all 16 viewport/view/density combinations listed above. [The five-question UX review](docs/UX-REVIEW.md) records the broader reasoning; [hardware verification](docs/HARDWARE-TEST.md) records physical evidence separately.

Remaining limitations are real: Windows Bluetooth discovery can still fail, very narrow/zoomed layouts can scroll, compact phone labels need first-time-user readability testing, and automated accessibility checks do not replace screen-reader/user testing. New room calibration, firmware updates, and TCL account workflows remain in TCL Home. Do not present them as working local features.

## Standing review rules

Before changing a screen, identify its task, reuse these tokens/components, and check its actual state data. After changing it, inspect both views and densities, one large and one phone window, keyboard recovery, selected-state contrast, and the manual connection escape route.

Reject purple/indigo page gradients, a new accent for every section, nested feature-card grids, decorative glass, enormous headings, marketing copy, icon-only replacements for unfamiliar actions, and hidden overflow. Do not change soundbar behavior for a visual redesign.

This file applies the requested [UI polish pack](https://aiuxplayground.com/prompts/for-ui-polish), particularly its [taste](https://aiuxplayground.com/prompts/add-taste-to-my-design), [editing](https://aiuxplayground.com/prompts/unslop-my-ui), [frontend polish](https://aiuxplayground.com/prompts/polish-frontend-ui), and [standing design rules](https://aiuxplayground.com/prompts/create-design-md) guidance to this specific controller. It records the implemented design; it is not a copied prompt or a claim of affiliation with Apple, Google, or TCL.
