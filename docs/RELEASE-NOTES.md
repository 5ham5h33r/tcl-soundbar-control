# Effects switches respond to mouse clicks

- Fixed Night mode, Surround Enhance, Dialogue Enhance, and DTS Virtual:X switches ignoring mouse input. Their shared template now provides a transparent 44 x 44 clickable area without changing the visible styling.
- Covers the effects in Controls, Sound settings, and the Remote companion panel. Values still follow soundbar reports.
- Includes the compact Expand button's centered, smaller icon and corrected padding.

Validation includes 152 native checks, with new pointer hit tests that reproduce the original failure instead of invoking click handlers directly. All four effects were also toggled and restored through real mouse clicks on the owner's S55H, with device-report confirmation. Original effect states and volume were preserved. Bluetooth and protocol code are unchanged.
