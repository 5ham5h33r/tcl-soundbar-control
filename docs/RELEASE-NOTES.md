# Windows native Bluetooth preview

Choose Exit from the tray before replacing the EXE. Keep it in the same folder so your shortcut and startup entry continue to work. This update contains the native Bluetooth backend and the existing tray interface.

- Windows Bluetooth is now handled by a bundled C# Windows SDK component. It owns a retained GATT session and waits for live reports before enabling controls. The browser renders the existing UI.
- Connect uses the saved device directly. Select soundbar is available from the narrow arrow beside it and opens an in-app selector. An existing explicit Windows app device choice migrates locally.
- Page reload, browser close/reopen, and tray hide/show preserve the native connection. Exit releases it. Light/dark mode, Remote view, startup, Always on top, and Now Playing remain available.
- Connection setup has bounded retries and cancellation. Settings and playback commands are never retried automatically or replayed on a replacement session. Session IDs reject stale queued commands.
- The Windows executable includes its native runtime. No .NET, Python, npm, or Node installation is required to run it.

The owner's hardware comparison and its limits are recorded in docs/HARDWARE-TEST.md. The packaged executable is unsigned. Source, volume, power, pairing and player settings were not changed during the reconnect diagnosis.
