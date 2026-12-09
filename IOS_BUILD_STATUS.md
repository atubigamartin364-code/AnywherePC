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

Face ID / Touch ID app locking is now implemented through a Capacitor 7-compatible native biometric plugin. The app can use Face ID or Touch ID with the iPhone passcode as the system fallback; the preference is stored locally and prompts again after the app has been backgrounded for more than 30 seconds. The build config includes Apple's Face ID usage description. This still requires physical-iPhone testing.\n\nRemote screen sharing, telemetry, background execution, and push notifications still need separate native implementation and testing under Apple's permissions and background-execution rules. Do not claim Android feature parity on iOS until each capability is implemented and tested.

## Current status

- Capacitor iOS dependency: declared in package.json.
- iOS Simulator build: automated.
- Unsigned physical-iPhone build: automated.
- Signed IPA / TestFlight / App Store: not available until Apple signing is configured.
- Native iOS biometric app lock: implemented; Face ID / Touch ID with passcode fallback; physical-device test pending.\n- Native iOS screen capture / remote stream: not implemented.\n- Native iOS telemetry / persistent background monitoring: not implemented.\n- Native iOS feature parity: partial; platform-specific work and physical-device tests remain.


## Combined delivery package

The workflow now publishes `AnywherePC-iOS-Combined-Delivery.zip`, containing both the simulator build and the unsigned physical-device build, a README explaining their use and limitations, and SHA-256 checksums. The two app bundles remain separate build targets; combining them in one ZIP does not sign or convert either into an IPA.
