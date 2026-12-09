# AnywherePC for iOS — build status

The repository contains the Capacitor iOS platform and a macOS/Xcode build workflow.

## Automated build outputs

The workflow builds and uploads two separate artifacts:
- An unsigned iOS Simulator app for simulator testing.
- An unsigned iPhone-device app build for later signing.

Both are unsigned. Neither is an installable IPA or a TestFlight package.

## Signing and distribution

Installing on a physical iPhone requires signing with an Apple Developer team and provisioning for that device. Free Apple ID personal signing generally requires Xcode on a Mac and is intended for personal testing with short-lived provisioning. TestFlight and App Store distribution require paid Apple Developer Program membership. Never share Apple ID passwords or two-factor codes in this repository or chat.

## iOS feature boundaries

The shared AnywherePC dashboard, authentication, cloud device registry, and other web-based features can run inside the iOS app. Android-only Java plugins are not iOS implementations. iOS requires separate Swift/Capacitor work where Apple exposes an equivalent API. Device administration, unrestricted background monitoring, and some Android recovery/app-control features have no equivalent public iOS API.

Remote screen sharing, telemetry, biometrics, background execution, and push notifications need physical-iPhone implementation and testing under Apple's permissions and background-execution rules. Do not claim Android feature parity on iOS until each capability is implemented and tested.

## Current status

- Capacitor iOS dependency: declared in package.json.
- iOS Simulator build: automated.
- Unsigned physical-iPhone build: automated.
- Signed IPA / TestFlight / App Store: not available until Apple signing is configured.
- Native iOS feature parity: partial; platform-specific work and physical-device tests remain.
