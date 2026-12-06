# AnywherePC Tab Session extension

This companion extension saves and restores open HTTP/HTTPS tab URLs. Chrome Sync can make the saved URL list available to other Chrome profiles signed into the same Google account with Chrome Sync enabled.

## Install in Chrome or Edge
1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode**.
3. Choose **Load unpacked**.
4. Select this repository's `browser-extension` folder.
5. Pin **AnywherePC Tab Session** to the toolbar.

Use **Save all open tabs** on the source browser and **Restore saved tabs** on the destination browser. Export/import JSON is also available.

## Important security and compatibility limits
- This restores tab URLs and pinned state, not browser cookies, passwords, private browsing data, active login sessions, form contents, history, or extensions.
- Sites may require sign-in again. Browser vendors deliberately restrict exporting authenticated browser sessions.
- Chrome Sync must be enabled for cross-device synchronization through Google. This extension does not upload browsing data to AnywherePC or another server.
- The Chrome Sync storage quota limits the size and number of tabs that can be saved.
