# AnywherePC for iOS — build status

The repository now includes the Capacitor iOS platform dependency and a macOS/Xcode CI workflow.

## What the iOS workflow does

- Builds the existing AnywherePC web application with the configured Supabase build secrets.
- Generates a native Capacitor iOS project.
- Synchronizes the web application into the iOS project.
- Compiles an unsigned iOS Simulator application with Xcode.
- Uploads the simulator build as a GitHub Actions artifact for 14 days.

## Important distribution limitation

The CI output is an **unsigned iOS Simulator build**, not an installable iPhone IPA. A physical iPhone release requires an Apple Developer team, a registered bundle identifier, signing certificates/profiles, and an archive/export process. Those account credentials and agreements must be supplied/accepted by the account owner.

## Native feature parity work still required

The existing Android application contains Android-only Java plugins for device monitoring, location, recovery, device administration, usage history, notifications, media access, app lock, and screen capture. These are not automatically implemented on iOS by adding Capacitor iOS. Each feature needs an iOS capability review and, where Apple's APIs permit it, a separate Swift/Capacitor implementation. Some Android capabilities (notably device-admin controls and unrestricted background monitoring) do not have equivalent public iOS APIs.

Remote screen sharing, device telemetry, biometric authentication, background execution, and push notifications must be tested on physical iPhones and designed around Apple's permission and background-execution rules before claiming feature parity.

## Current status

- Capacitor iOS dependency: added.
- iOS CI workflow: added.
- Simulator compilation: runs in GitHub Actions; check the workflow result before treating it as built.
- Signed iPhone IPA / TestFlight / App Store: not yet available.
- Native iOS feature parity: not yet implemented or certified.
