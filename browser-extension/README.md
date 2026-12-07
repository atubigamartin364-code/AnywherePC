# AnywherePC Tab Session & Web History companion

Optional Chrome/Chromium Manifest V3 extension.

## Cross-device tab sessions
1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable Developer mode and choose **Load unpacked**.
3. Select this `browser-extension` folder.
4. Use **Save all open tabs** on the source browser and **Restore saved tabs** on the destination browser. Chrome Sync must be enabled and both profiles must use the same Google account.

Only normal HTTP/HTTPS tab URLs and pinned state are saved. Cookies, passwords, active login sessions, form contents and private browsing sessions are not transferred.

## Optional web browsing history
- Disabled by default. The user must explicitly enable **Local visit recording** in the extension popup.
- Records future HTTP/HTTPS URL, page title and timestamp; it does not import pre-existing history.
- Stored locally in the browser extension storage, not sent to AnywherePC or Supabase.
- Maximum 500 entries with seven-day retention; the user can pause, export or clear the records.
- Incognito access is disabled.
- Chrome/Chromium requires the History permission, which is disclosed during installation.

## Not yet integrated
History export is currently a user-controlled JSON file. It is not automatically synced into the AnywherePC dashboard. Cross-device tab session uses Chrome Sync, not AnywherePC's own backend. Do not label either as a completed AnywherePC cloud integration until authenticated import/sync, deletion and retention handling are implemented and tested.
