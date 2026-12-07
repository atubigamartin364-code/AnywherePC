# AnywherePC Activity Centre — Product and Implementation Blueprint

## Product objective
Build an owner-configurable Activity Centre that records supported device activity only while AnywherePC monitoring is running and the relevant category is enabled. Every collection category is independently selectable, visibly permission-gated, and reversible.

## User control model
- All optional activity categories are OFF by default.
- A first-run Activity Centre setup screen explains each category, what is collected, why it is useful, retention, and required Android permission.
- The user selects categories individually and confirms each Android system permission.
- A persistent monitoring notification and in-app status show when activity monitoring is active.
- Pause all, pause category, export, and delete controls are available.
- No collection starts merely because the app is installed or an account signs in.
- No stealth mode, hidden recording, keylogging, password capture, or collection of private message contents.

## Selectable collection categories

| Category | What can be recorded | Requirements / limits |
|---|---|---|
| App usage | App name/package, foreground start/end, duration, last used | Android Usage Access; app usage events are not keystrokes or app content |
| Web activity | Visited URL/title, visit time, duration where supported | Explicit browser integration or user-enabled browser history import; Android cannot universally read every browser's history |
| Screen-time summaries | Daily totals and per-app totals | Derived from permitted app-usage events |
| Continue Anywhere | User-saved task title, URL, document reference, note, checkpoint | App-specific integrations; cannot restore arbitrary private app screens |
| Account security | AnywherePC sign-in/out, account identifier, device, timestamp, session/security events | Only activity inside AnywherePC; device holder identity cannot be inferred from email |
| File activity | User-authorized file name, type, operation, timestamp, selected folder metadata | Android Storage Access Framework / selected-folder access; no unrestricted file scraping |
| Photos and videos | User-selected media metadata and optional backed-up copies | Android Photo Picker or explicit media permission; upload only after clear confirmation |
| Calls | Call log metadata such as number/contact, direction, time, duration | Only if policy, Android version, default-dialer status, and explicit permission allow; otherwise unavailable |
| Notifications | App, notification time, and optionally user-approved notification text | Notification access is powerful; content capture is separately opt-in and sensitive apps can be excluded |
| Screen sharing / session record | Live screen view during an explicitly started session; session start/end and participants | Android MediaProjection consent each session; visible indicator; no silent/background recording |
| Location | Location samples and route history | Separate location permission, explicit sampling interval, visible status, pause/delete controls |
| Device health | Battery, temperature, RAM, storage, network, CPU when supported | Device APIs and OEM limitations; unavailable metrics must be labelled accurately |

## Activity timeline
Each event should include:
- event ID, owner account ID, device ID, category, event type
- app/package or resource reference where applicable
- start/end timestamps and calculated duration
- collection source and permission/consent version
- sync timestamp and integrity metadata

Timeline filters: device, date range, category, app, account, and event type. Show gaps when monitoring was paused, permission was revoked, device was offline, or Android stopped the service. Never imply complete history during gaps.

## Continue Anywhere
Each supported activity can expose a user action:
- Reopen supported URL.
- Reopen an app (where Android permits launching it).
- Open a user-selected file or document.
- Resume a saved note, link, or task checkpoint.
- Rejoin an approved remote session.

Do not promise restoration of arbitrary third-party app state. Apps control their own session restoration and authentication.

## Privacy, identity, and security
- Separate device owner from the AnywherePC account currently signed in.
- Log account sign-in/out and sensitive actions within AnywherePC.
- An unfamiliar account sign-in can trigger an alert, but the account email does not prove who physically used the device.
- Encrypt sensitive records in transit and at rest; enforce per-user and per-device row-level access.
- Provide configurable retention (for example 7, 30, 90 days, or manual deletion), export, and deletion.
- Exclude passwords, authentication tokens, private chat bodies, message contents, keystrokes, and hidden microphone/camera capture.
- Screen capture and notification contents require separate, prominent consent and visible indicators.

## Proposed Activity Centre interface
1. Overview — monitoring state, enabled categories, last sync, coverage gaps.
2. App Timeline — app opens/closes and time spent.
3. Web History — supported browser history.
4. Continue Anywhere — saved resumable tasks.
5. Account & Security — AnywherePC account sessions and security events.
6. Files & Media — user-authorized file/media activity.
7. Calls & Notifications — only where supported and separately enabled.
8. Screen Sessions — explicit screen-sharing sessions and their audit records.
9. Permissions & Controls — category toggles, Android permission status, pause/resume.
10. Privacy & Data — retention, export, and delete.

## Technical delivery sequence
1. Inspect Android manifest, native plugins, monitoring service, and current database schema.
2. Add consent/preferences schema and RLS policies before collecting new data.
3. Implement Android Usage Access collection and a foreground service with visible status.
4. Implement event batching, retry, offline queue, and server-side ownership validation.
5. Add the Activity Centre dashboard, filters, summaries, and coverage-gap indicators.
6. Implement Continue Anywhere for URLs, user-selected files, notes, and app launches.
7. Add separately permission-gated integrations only where Android and platform policies permit.
8. Test permissions granted/denied/revoked, reboot, battery restrictions, offline periods, account switching, and data deletion.
9. Verify production build and real-device behavior before describing a feature as operational.

## Important platform boundaries
Android does not provide a universal API to inspect every app's private contents, every chat, every call, every file, or every screen. Accessibility services must not be repurposed for covert surveillance. Some capabilities require default-app roles, special permissions, app-specific integrations, user-selected content, or may not be available at all. The interface must state these limitations rather than display fabricated or inferred data.
