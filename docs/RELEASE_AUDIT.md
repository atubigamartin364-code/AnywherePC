# AnywherePC pre-release audit

Audit date: 2026-12-08

## Release hardening completed

- Published `www/privacy.html` with disclosures for account data, device telemetry, optional permissions, location/recovery, activity categories, user-selected files, AI requests, remote sessions, service providers, retention and user controls.
- Added Privacy Policy links to the public dashboard footer and product manual.
- Preserved server-side secret handling: service-role and AI provider credentials must remain in Supabase Edge Function secrets or GitHub Actions secrets; they must never be exposed in browser code, APK assets or public repository files.
- Android CPU telemetry now distinguishes system-wide CPU from AnywherePC process CPU. Ordinary Android apps may be restricted from reading system-wide CPU counters; a missing value must be shown as unavailable/restricted, not fabricated.
- Android CI now validates frontend JavaScript syntax, Windows-agent Python syntax, Supabase Edge Function types, Vite build, Android lint, release APK signatures, application ID, and matching SHA-256 signing-certificate fingerprints. It publishes one universal `AnywherePC.apk`; the debug APK is isolated in a separate short-retention CI artifact.

## Verified in cloud / CI before this final privacy-policy commit

- Android Build #505 completed successfully for commit `a0396018938347babca1e249c1d1083dba70ac95`.
- Website deployment for that same prior commit completed successfully.
- The current final commit still requires its own website and Android workflows to finish successfully. A cancelled workflow is not a pass.
- Supabase security, performance and health advisor checks previously completed. The remaining leaked-password-protection warning requires an Auth setting change and may depend on the Supabase plan.
- Automated compilation does not certify real-device behaviour.

## Feature limitations that must remain visible

- Activity Centre Web History, Call History, Notifications, File Activity and Photos & Videos are not all available as cloud integrations. Supported notification metadata is limited and local; it is not notification-content surveillance.
- Remote screen sharing is experimental until verified end-to-end on physical Android and desktop devices over Wi-Fi and mobile data. TURN configuration may be needed on restrictive networks.
- Lost-device GPS/BLE recovery requires owner initiation, permissions, supported hardware, battery and network. A powered-off phone cannot transmit its location.
- Windows monitoring, owner-authorized commands and activity history require installation and testing on supported Windows versions. Windows remote wipe is not implemented.
- Browser tab restore restores URLs and pinned state, not cookies or authenticated sessions. Browser history is opt-in and local to the extension; it is not cloud history.
- Secure file transfer and cross-device handoff require tests for interrupted networks, duplicate transfers, expired/revoked sessions and app restarts.
- Reliable cloud push notifications require Firebase Cloud Messaging setup, token lifecycle handling and delivery tests. Do not show a push-success state before that exists.
- Subscriptions and payments are not active. Do not charge users until a payment provider, server-side verification, entitlement enforcement, refunds and billing support are implemented and tested.
- The direct-download public beta is a production-key-signed universal APK, but remains a beta and is not a Google Play production release. Google Play release still requires the signed AAB, store disclosures, privacy-policy review and Play Console testing. A valid signature does not guarantee that Play Protect will suppress warnings for an app installed from outside Google Play.

## Required physical-device acceptance tests

1. Install the latest final-commit APK and verify Google sign-in, automatic registration and heartbeat.
2. Restart the TECNO phone; verify heartbeat resumes without duplicate device registration and document any OEM battery/autostart steps.
3. Confirm telemetry freshness and verify app CPU only when Android exposes a usable process CPU clock. Do not promise system-wide CPU.
4. Test invitations using two separate accounts, including accept, decline, revoked access and an expired session.
5. Test screen sharing with explicit on-device consent, session termination and both Wi-Fi and mobile data.
6. Test location/BLE recovery with permissions granted and denied, visible foreground notification, stop/restart, reboot and background restrictions.
7. Install the Windows agent on a real supported PC; test heartbeat, commands, network loss/reconnect and autostart.
8. Test file transfer and cloud storage with larger files, cancelled uploads, interrupted connections and revoked sessions.
9. Verify AI provider configuration, rate limits, provider errors and that no provider key is exposed in browser assets or the APK.
10. Review the privacy policy against the final deployed features and applicable Ghanaian data-protection requirements before broad commercial launch.

## Release classification

AnywherePC may be offered as a controlled public beta after the final-commit CI passes and the privacy policy is deployed. It must not be described as fully certified or production-ready until the physical acceptance tests and Google Play production gates are completed.
