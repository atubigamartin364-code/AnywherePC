# AnywherePC integrated feature centers

This branch includes these working components, subject to device/browser permissions and testing:

- Device Center: registered device inventory, heartbeat telemetry, online/offline status and existing screen-sharing access flow.
- Location Center: user-initiated one-time location sharing from Android (runtime permission required) and supported browsers. Location history is owner-scoped.
- Security Center: owner-recorded lost-device alerts, Android device-admin activation, Android/Windows screen-lock commands, and Android wipe requests that require a separate confirmation on the target phone.
- Command Queue: owner-authorized `ring`, `refresh_status`, `lock_screen` and Android `wipe_request`. Agents poll the authenticated command endpoint.
- Cloud Files: private account-scoped storage bucket with upload, download, folder management and browser-based folder synchronization on desktop Chrome/Edge while the AnywherePC tab remains open.
- Sync Center: account-scoped saved notes and links.
- Universal Clipboard: account-scoped text snippets saved explicitly by the user; no silent clipboard scraping.
- Continue Anywhere: account-scoped URL/text handoffs with a seven-day expiry.
- Browser Tab Session: optional Chrome/Edge extension saves and restores tab URLs using Chrome Sync; it does not copy cookies or logged-in sessions.
- Device Connections: existing pairing codes, invitations, approvals and remote-access session setup.

## Backend functions

- `device-agent-token`: issues a per-device secret after authenticating the owner.
- `device-heartbeat`: validates the device token and updates telemetry.
- `device-command-poll`: validates the device token, delivers queued owner commands and accepts acknowledgements.
- `device-location-report`: validates the device token and stores a user-consented Android location fix.

## Security and operational limits

- Device tokens are stored encrypted using Android Keystore on Android.
- Device location is captured only after explicit user action and OS permission; offline or powered-off devices cannot report fresh GPS.
- Android device administration must be explicitly enabled on the phone through Android's system confirmation screen. Android lock commands require that approval.
- Android wipe requests only open a local warning dialog. Erasure occurs only after the person holding the phone confirms the destructive action on that phone. Android may additionally require fully managed device-owner provisioning; a denied request does not erase data.
- Windows screen locking requires the updated Windows agent to be running. Windows remote wipe is not implemented.
- Folder sync requires desktop Chrome/Edge File System Access support and a user-selected folder. It runs only while the browser tab is open, does not propagate deletions, and preserves local conflict copies. It is not an always-on OS background sync daemon.
- Browser tab restore restores URLs and pinned state only. It cannot transfer cookies, passwords, active login sessions, private browsing state, or form contents; sites may ask the user to sign in again.
- Clipboard sync is explicit user-submitted text; no OS clipboard interception.
- Remote screen access remains a separate explicit user-approved flow and still needs end-to-end device testing.
