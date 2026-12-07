# AnywherePC Activity Centre — implementation status

## Grouped activity areas

- **Apps & productivity:** App Timeline, Screen Time, Continue Anywhere, Web History.
- **Communication & relationships:** Account History, Call History, Notifications.
- **Files & media:** File Activity, Photos & Videos.
- **Device, security & connections:** Device Health, Connection History, Screen Sessions.
- **Location & safety:** Location History, controlled separately from Activity History.

Every category is off by default and saved per user and device. Pausing collection switches every category off for the selected device. The interface distinguishes supported categories from integrations that are not active; selecting a future category stores a preference but does not falsely claim that data is being collected.

## Active integrations

- Android App Timeline and Screen Time use Android Usage Access only after the owner enables one or both categories and grants the system permission.
- Android activity events are deduplicated using a per-device idempotency key and the dashboard limits history reads to the most recent 7 days and 100 events per refresh.
- Windows foreground-app history remains explicitly opt-in in the Windows agent. It records process names and estimated foreground duration only; it does not record window titles, screen contents, keystrokes, messages or passwords.
- Device Health records only threshold crossings (low battery, low free storage, high reported battery temperature) when Device Health is enabled.
- Continue Anywhere displays saved user-created handoffs for the selected device; app-internal state restoration remains app-dependent.
- Security History displays recorded device-security events for the selected device; it does not claim to show every account sign-in.
- Location History displays owner-authorized location reports only when the separate location-sharing feature has already saved them.
- Screen Sessions displays remote-access session history for the account when that category is enabled.
- Connection History records a reconnection event when a new heartbeat follows a gap greater than two minutes, and only when Connection History is enabled.
- The dashboard exposes a user-controlled delete action for the selected device's recent activity events and Windows summaries.

## Performance and retention safeguards

- Android Usage Access is not queried when App Timeline and Screen Time are both off.
- Android event uploads are deduplicated and bounded; the Activity Centre reads a limited result set rather than downloading unbounded history.
- Windows foreground sampling remains at five-second intervals, but local state is persisted once per minute and synced every five minutes to reduce disk writes.
- A rolling seven-day retention cleanup is performed when the Activity Centre is opened/refreshed for a device, with a local per-device daily throttle.
- Optional activity capture is isolated from the normal device heartbeat. The heartbeat stores only state changes and threshold crossings for enabled categories.
- Activity capture does not inspect private application content.

## Not yet active

Web History, Call History, Notifications, File Activity and Photos & Videos remain marked as unavailable until their platform-specific, permission-based integrations are delivered and tested. Continue Anywhere is limited to user-created handoffs; it does not restore arbitrary app-internal state. Security History is limited to device-security events, not a complete account sign-in audit. Preferences for unavailable categories do not activate collection.

## Verification limits

Cloud code and source updates are committed and CI checks are triggered. Physical validation is still required on supported Android versions and a Windows device. OEM power management and Android permissions can affect background behavior. Windows Activity History remains off unless the device owner explicitly enables it in the Windows agent.
