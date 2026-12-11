# Android beta release verification

## Public download

The public Android beta publishes one direct-install APK:

- `AnywherePC.apk` is copied from Gradle's universal APK output.
- It bundles the configured ARM64, ARMv7 and x86_64 native libraries. Users do not need to select a processor-specific download.
- It keeps the application ID `com.dwsetechnologies.anywherepc` and is signed with the persistent DWSE Technologies release key.
- The Android App Bundle (`.aab`) and ABI-specific APKs are retained as CI artifacts for future store distribution and diagnostics. The debug APK is uploaded separately and is never published as the public download.

A universal APK does not mean support for every possible Android device. The device must meet the app's Android minimum version, hardware and Google-service requirements. The universal package also cannot guarantee that Google Play Protect will suppress its warning for an app distributed outside Google Play.

## Required CI checks

- JavaScript syntax checks pass.
- Vite production build completes with the configured Supabase URL and publishable/anon key.
- Capacitor Android project is regenerated while preserving native integration files.
- Android lint, debug APK assembly, signed release APK assembly and release bundle assembly pass.
- Every release APK is non-empty, cryptographically verified, and has the expected application ID.
- Every release APK has the same SHA-256 signing-certificate fingerprint.
- The universal APK is copied to the single public filename `AnywherePC.apk`.
- Only after validation are release artifacts uploaded and the universal APK published.

## Installation guidance

Share only the public `AnywherePC.apk` release link with ordinary testers. Do not share `app-debug.apk`, an extracted `base.apk`, or the `.aab` file as an installable download. Keep Play Protect enabled; investigate any warning rather than instructing users to bypass Android security.

## Device acceptance tests

Before treating a beta as verified, install the public universal APK on physical Android devices covering supported Android versions and test sign-in, device registration, heartbeat, invitations and approval, remote-session consent, location permission handling, lost-device reporting, Bluetooth recovery participation, and background operation under battery restrictions.

A successful CI build proves compilation and signing checks only. It does not prove device-level behavior, compatibility with every Android device, or that a phone can be located while powered off.
