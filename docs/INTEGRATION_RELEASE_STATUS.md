# AnywherePC integrations: release verification matrix

This document distinguishes implemented code from capabilities that still require external credentials, user setup or real-device tests. A successful CI build does not prove a physical integration works.

## Implemented in this release branch

### Android notification metadata history (new, opt-in)
- Native NotificationListenerService and Capacitor bridge are registered.
- The owner must manually enable AnywherePC in Android Notification Access settings.
- Stores only app package identifier, posted/removed event type, timestamp and a non-reversible local key hash.
- Does not store notification title, body, sender, images, action buttons or message content.
- Local ring buffer is capped at 300 events; user can read or clear through the native bridge.
- Not yet synchronized to the cloud dashboard. Physical permission and notification delivery tests are required.

### Android user-selected media and files (new)
- Native system document picker exposes explicit multi-select for images/videos and arbitrary files.
- Android grants access only to user-selected items. No background gallery scan or silent file-system crawl.
- The plugin returns content URIs, display names, MIME types and sizes.
- This is a safe picker integration, not automatic camera-roll backup, general file-activity monitoring or a completed cloud media sync.

### Android lost-device recovery
- Existing owner-started foreground recovery service supports permission-based location and BLE encounter reporting.
- A visible ongoing notification includes a stop action.
- Requires location/Bluetooth permissions, location services, supported hardware and network availability.
- Physical background, reboot, battery-optimization and real-world accuracy tests remain required. Do not claim guaranteed recovery.

### Windows agent reliability (updated)
- Heartbeat retry now uses bounded exponential backoff (15-second minimum configured interval; retry delay capped at 15 minutes).
- A successful heartbeat resets the failure counter.
- Existing device-token authentication and telemetry remain in place.
- Installer and real-PC heartbeat/autostart tests are still required on supported Windows 10/11 and legacy Windows 7 separately.

### Browser companion
- Existing tab session save/restore remains URL-only and uses Chrome Sync.
- Optional browsing history captures future visits locally after explicit opt-in; 500-entry cap and seven-day retention, with export/clear.
- It is not yet connected to the AnywherePC cloud dashboard.

## Not completed / blocked pending platform or deployment requirements

### Call history
- No CALL_LOG permission or silent call-log collection is added.
- Android call-log access is a restricted permission and is limited by Google Play policy to eligible core use cases/default-handler roles or approved exceptions. A general device-monitoring app must not assume it can access this data.
- Revisit only if the distribution channel, declared core functionality and policy eligibility support it. Otherwise keep unavailable.

### Reliable push notifications
- Android local notifications and Windows toast reminders are not equivalent to cloud push delivery.
- Production FCM requires a Firebase project, Android google-services configuration, Firebase messaging dependency, server-side service-account credentials, token registration/rotation and delivery/retry handling.
- Those credentials/configuration are not present in this code change; do not ship a fake push-success indicator. Multi-device delivery, token revocation and notification permission tests remain required.

### General file activity and automatic photo/video sync
- Android scoped storage does not allow unrestricted background observation of all user files/media.
- Current supported path is explicit system-picker selection. Continuous folder sync requires user-granted Storage Access Framework tree access or a separately designed, visible opt-in media backup flow, with deletion/retention controls.
- Do not claim full file activity monitoring or automatic media integration yet.

### Cross-device handoff
- Existing session and transfer features require authenticated users and approved active remote sessions.
- End-to-end tests must cover at least two physical devices, interrupted network, duplicate transfer, expired/revoked session and recovery after app restart.

### Screen sharing and sensitive commands
- Screen capture remains owner-approved and foreground-visible.
- Sensitive commands remain subject to owner approval and device platform safeguards.

## Required final verification
1. CI Android lint/build, JavaScript syntax, Python syntax and Edge Function type checks pass on the final commit.
2. Install the generated APK on a real Android phone; grant and revoke notification access; test picker selection/cancellation and local clear.
3. Test location/BLE recovery with permissions both granted and denied, and stop/restart behavior.
4. Test two-device session handoff and file transfer over Wi-Fi and mobile data.
5. Install Windows agent on a real supported PC, confirm heartbeat, disconnect/reconnect network and verify retry recovery and autostart.
6. Configure and test FCM only after Firebase project configuration and secrets are supplied.
7. Keep unsupported capabilities clearly labelled until these tests pass.
