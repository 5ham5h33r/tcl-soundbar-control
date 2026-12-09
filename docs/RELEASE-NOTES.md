# Saved soundbar discovery recovery

- Connect now refreshes Windows Bluetooth discovery once if the saved control device is missing from the current cache, then retries using the current Windows device record. Successful connections remember that record for later use.
- Discovery combines Windows device enumeration with active scans that allow extended advertisements. A saved record is no longer counted as a device detected in the current scan.
- Select soundbar no longer repeats the stale instruction to open Select soundbar. A failed selection stays in the selector with its actual connection error. Scan again remains available to cancel a pending attempt and start fresh.
- Closing the selector cancels its pending attempt. Late results cannot close another dialog or reconnect after cancellation. An already connected soundbar is identified as Connected.

The control protocol and sound-setting packets are unchanged. There are 147 isolated native checks, including forced cold-cache recovery, bounded failure, cancellation, identity matching, old saved-file compatibility, selector messages, and the existing 59 protocol vectors. The full JavaScript/browser regression suite remains required for release.
