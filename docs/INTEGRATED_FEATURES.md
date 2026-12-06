# AnywherePC integrated feature centers

This branch includes the following integrated areas:

- Device Center: registered device inventory, heartbeat telemetry, online/offline status and existing screen-sharing access flow.
- Location Center: user-initiated one-time location sharing from the Android app (runtime permission required) and supported browsers. Location history is owner-scoped. No covert or guaranteed offline tracking.
- Security Center: owner-recorded lost-device alerts and security-event history. Remote lock/wipe is not implemented.
- Command Queue: owner-authorized `ring` and `refresh_status` commands. Android and Windows monitoring agents poll the authenticated command endpoint and acknowledge execution.
- Sync Center: account-scoped saved notes and links.
- Universal Clipboard: account-scoped text snippets, saved explicitly by the user; no silent clipboard scraping.
- Continue Anywhere: account-scoped URL/text handoffs with a seven-day expiry.
- Device Connections: existing pairing codes, invitations, approvals and remote-access session setup.

## Backend functions

- `device-agent-token`: issues a per-device secret after authenticating the owner.
- `device-heartbeat`: validates the device token and updates telemetry.
- `device-command-poll`: validates the device token, delivers queued owner commands and accepts acknowledgements.
- `device-location-report`: validates the device token and stores a user-consented Android location fix.

## Security and operational notes

- Device tokens are stored encrypted using Android Keystore on Android.
- Device location is captured only after an explicit user action and OS permission.
- Location cannot be refreshed while the device is powered off, offline, or has location services disabled.
- The browser location control uses the browser's location permission and stores the location against the selected registered device.
- The current sync, clipboard and handoff centers provide account-backed text/link storage. Full automatic file synchronization, universal OS clipboard interception, browser-tab session restoration, remote lock and remote wipe remain future work.
- Remote screen access remains a separate explicit user-approved flow.
