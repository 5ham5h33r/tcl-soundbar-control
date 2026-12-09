# Native Windows app

Soundbar Control 1.1.0 now runs entirely as a native Windows application. **Download TCL-Soundbar-Control.exe and double-click it.** Chrome and Edge are no longer needed. The .NET runtime is included.

- Keeps Controls and Remote, light/dark/system appearance, compact/expanded windows, and the existing Windows Bluetooth engine.
- Keeps the connection alive when X or Minimize hides the window. One tray click hides or shows it. The tray includes Always on top, Run at Windows startup, and Exit.
- Click anywhere in Now Playing to open its player. Artwork, app name, title, artist, and empty space are one accessible target. Browser playback opens the browser window.
- Refines compact navigation, Expand sizing, the volume readout, spacing, and Connect hover contrast. The selected input has a smooth sliding underline that follows soundbar reports and respects the Windows animation preference.
- Preserves the native preview's device choice and preferences. Adds a clean exit command for future upgrades.

**Upgrading:** choose Exit in the current controller's tray menu before replacing the EXE. Keep your previous version until the new one is running. The old browser-based Windows app and the preceding WPF preview remain available under earlier releases.

Checks include 132 native assertions with 59 protocol vectors, packaged process lifecycle checks, the full JavaScript/browser regression suite, and the physical-device checks documented in the repository. This independent app remains unsigned. New room calibration, firmware updates, and TCL account features still use TCL Home.
