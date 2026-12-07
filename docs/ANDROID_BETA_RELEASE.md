# Android beta release verification

The Android workflow builds a debug APK and a release AAB. The public beta release intentionally publishes the debug APK for controlled testing; it is not a Play Store production release.

## Required checks

- JavaScript syntax checks pass.
- Vite production build completes with the configured Supabase URL and publishable/anon key.
- Capacitor Android project is regenerated while preserving native integration files.
- Android lint, debug APK assembly, and release bundle assembly pass.
- The APK and AAB are uploaded as workflow artifacts.
- The beta release is updated from the integrated-upgrade branch.

## Device acceptance tests

Before treating a beta as verified, install it on a physical Android device and test sign-in, device registration, heartbeat, invitations and approval, remote-session consent, location permission handling, lost-device reporting, Bluetooth recovery participation, and background operation under battery restrictions.

A successful CI build proves compilation only. It does not prove device-level behavior or that a phone can be located while powered off.
