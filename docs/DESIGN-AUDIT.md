# Design audit: amplifier front panel

Reviewed the 0.4.0 interface using the user's requested [vibecoded-design-tells](https://github.com/JCarterJohnson/vibecoded-design-tells) reference, its [unslop-ui skill](https://github.com/JCarterJohnson/vibecoded-design-tells/blob/f7c4aefc2c797a66e55b49354a93917ab60d33ac/skill/SKILL.md), and the linked tells/decision-making guides.

The design brief is a local S55H audio controller. Its reference is audio equipment: a readable front-panel instrument, direct connector selection, familiar volume adjustment, and a physical handset. The main task is seeing and changing current listening settings. This is the reason for the composition and typography.

## Scanner result

The reviewed upstream standard-library scanner ran against `public/` with every severity enabled. It inspected nine frontend files and reported zero high, medium, or low findings; weighted score 0. No suppression comments were added and the scanner was not modified.

- Upstream revision: `f7c4aefc2c797a66e55b49354a93917ab60d33ac`.
- Scanner SHA-256: `601508223a87f2e891128dbe098e0aa75013e3a8fade327793f9323676fe1533`.
- Tool and raw report stay in ignored research/artifact directories. No runtime dependency or downloaded audit code is shipped.

This score covers the scanner's literal patterns. Composition and usability require the separate visual and interaction review below.

## Manual review

| Concern                                    | What changed / current assessment                                                                                                                                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Uniform boxed controls                     | Inputs use connector icons and an underline; modes use selection dots; tone uses sliders; effects use switches. They have different jobs and different treatments.                                            |
| Equal weight for all settings              | Volume, input, and mode share the primary instrument. Tone/effects/profiles are secondary.                                                                                                                    |
| Excessive boundaries                       | Removed the repeated button outlines and section-divider grid from Controls. Space and two surface tones establish grouping.                                                                                  |
| Generic settings-dashboard composition     | The broad listening panel and narrower adjustments column follow the audio task. No feature cards, marketing headline, or CTA section is present.                                                             |
| Replacing one default palette with another | Removed the earlier beige/olive cast. Light uses cool gray/white; Dark uses graphite. Amber belongs primarily to the reported volume in the dark instrument, rather than being spread across every selection. |
| Font chosen by default                     | Bahnschrift provides the instrument's technical numerals and input readout. Segoe UI supports familiar Windows control text. All fonts remain local.                                                          |
| Repetitive icon/caption decoration         | Connector icons remain useful; visually repeated effect captions and mode icons were removed from the main view. Accessible descriptions remain.                                                              |
| Fake audio activity                        | No animated waveform, fabricated meter, track metadata, or unverified codec badge. Readouts follow existing confirmed state.                                                                                  |
| Poor fit or clipping                       | The 32-case layout audit covers two themes, views, and densities across four viewport sizes. No page overflow in those cases. Normal scrolling remains available at unusual sizes or high zoom.               |
| Decorative motion                          | Only brief button feedback and the existing handset press. Reduced motion is honored.                                                                                                                         |
| Loss of recovery or state clarity          | Choose soundbar remains reachable during pending connections. Mute is explicit; dropped connections clear values. Existing command/state tests cover these behaviors.                                         |

## Deliberate choices retained

- Rounded handset keys follow the physical remote. Switches, slider thumbs, and status dots use round shapes for recognition. This does not justify rounded boxes around every setting.
- The handset's restrained material gradient models the existing physical object. The slider's hard-stop gradient represents its numeric fill. Neither is a decorative page gradient.
- The HDMI connector can be purple because it corresponds to the soundbar's input indicator. Purple is not the interface's primary color.
- Native Windows body typography is appropriate for ordinary control labels. Replacing readable local text with a fashionable downloaded font would add a dependency without strengthening this product.
- The large readout earns its space by showing actual listening state. It is not a promotional hero or an invitation to add decorative meters.
- The Bluetooth picker recovery action stays available even though a second connection-related action adds some visual complexity. The user's previous recovery failures make it useful.

These are product decisions, not scanner workarounds. Continue using [DESIGN.md](../DESIGN.md) for implementation and the [five-question UX review](UX-REVIEW.md) for usability. Preserve the Bluetooth boundary during visual work.

## Interaction and icon follow-up (0.5.0)

Applied the additional user-requested Snyk reference and its linked UI/UX Pro Max guidance to the existing audio direction. Targeted searches returned relevant guidance on web/native target-size distinctions, icon control names and semantics, and loading feedback. Primary targets are now 44px; labels and icons are consistently sized. The physical handset retains hardware proportions and smaller keys, with larger companion choices.

The current input and sound-mode names now have matching state-driven icons. Compact is a 430px-wide phone presentation selected explicitly, with sound settings in a dialog. Auto preserves the no-scroll acceptance windows; Compact permits vertical scrolling in short windows. Profiles, input choices, and explanations use native dialogs with focus restoration, and status feedback remains visible inside control dialogs. The Bluetooth transport, protocol, remembered-device code, and command-handling tail of app.js remain byte-for-byte unchanged.

Lucide 1.88.0 selected SVGs are bundled locally with ISC/MIT notices. The connector-specific optical and handset outline glyphs are original. No decorative meter, animation, downloaded font, or new runtime framework was introduced.

## Window and interaction follow-up (0.6.0)

The user's screenshots exposed a generic button-hover fill leaking onto the switch's larger hit area. Hover/focus now follow only the visible track. One shared indicator slides between segmented choices instead of leaving independent selection/highlight boxes. Mode changes remain report-driven and reduced motion removes the transition.

The user requested Windows Settings colors, superseding the earlier amber readout and per-input LED hues. Neutral #202020/#2b2b2b dark surfaces, a light counterpart, and blue accents now define the palette. The physical handset retains its material reference. [Microsoft's color guidance](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/color) informed this interpretation; the app does not read a custom OS accent color.

Compact previously narrowed only the page, leaving a wide browser app window. A separate, constrained native window bridge now resizes that window and restores the saved placement, without navigation or Bluetooth changes. Monitor scaling, taskbar bounds, request-origin/token validation, rejected payloads, and actual native resizing/restoration are checked.

Targeted UI/UX Pro Max searches for toggle-hover and loading feedback recommended subtle component feedback and preserving layout/focus without flashing for quick work. Temporary locks now preserve focus and brightness, pending settings expose accessible busy state, and confirmed-state selections remain unchanged until a report. Each tone has an explicit reset-to-0 shortcut. Try demo explains simulation and disappears during a real connection.
