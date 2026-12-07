# AnywherePC pre-release audit

Audit date: 2026-12-07

## Corrections applied

- Location reports now preserve the original GPS capture timestamp when queued offline and uploaded later.
- Location reports now persist the resolved area name, validate coordinate/accuracy/timestamp ranges, and update the device-token last-used timestamp.
- Android recovery now consistently declares all currently active foreground-service types when location and BLE are enabled together.
- BLE beacon expiry cleanup now runs only after a device token is validated; the BLE Edge Function source is tracked in this repository.
- Android CI now checks every frontend/browser-extension JavaScript file, compiles all Windows-agent Python files, type-checks every Supabase Edge Function, builds the web bundle, runs Android lint, and assembles APK/AAB outputs.

## Verified in cloud / CI

- Supabase security, performance and health advisor checks complete. The only remaining warning is leaked-password protection, which is an Auth setting requiring a paid Supabase plan.
- All Supabase Edge Functions in the repository passed Deno type-checking in the Android CI run that reached that step.
- Frontend JavaScript syntax, Windows-agent Python compilation, web build, Capacitor regeneration and native integration file checks passed in that run.
- Physical Android/Windows testing is not represented by CI compilation and remains outstanding.

## Features not to misrepresent as complete

- Activity Centre Web History, Call History, Notifications, File Activity and Photos & Videos are still unavailable integrations.
- Remote screen sharing needs end-to-end testing on real Android and desktop devices, including network traversal. A TURN server is optional configuration and may be required on restrictive networks.
- Lost-device GPS/BLE recovery needs testing with at least two compatible phones and OEM background restrictions. A powered-off phone cannot transmit GPS or BLE.
- Windows monitoring, owner-authorized commands and activity history need validation on supported Windows versions. Windows remote wipe is not implemented.
- Browser folder synchronization is tab-bound and requires a supported desktop browser and a user-selected folder; it is not an OS background sync service.
- Browser tab restore restores URLs/pinned state only, not cookies or authenticated sessions.
- Universal Clipboard is explicit user-submitted text, not silent OS clipboard synchronization.

## Release classification

The Android APK published by the workflow is a debug/testing APK, not a production-signed Google Play release. Successful build and lint checks do not certify behavior on every Android version or device manufacturer.
