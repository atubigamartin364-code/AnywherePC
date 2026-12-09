# AnywherePC for iPhone — implementation status

## Platform foundation
- Capacitor iOS target is enabled using the existing app identifier: `com.dwsetechnologies.anywherepc`.
- The iPhone build uses the existing Vite web application and Supabase backend.
- GitHub Actions builds both an iOS Simulator app and an unsigned iPhone device target on macOS.
- The iOS build is isolated on the `ios-foundation` branch; the existing Android release branch is unchanged.

## Shared app features
- Existing account sign-in and Supabase-backed dashboard.
- Device list, device status, invitations and shared cloud records where the existing web implementation supports them.
- Existing website pages and account-scoped cloud features.

## Native iPhone work still required
1. Add an iOS installation identity and secure device-token storage; do not reuse the Android identity plugin.
2. Implement an iOS heartbeat/reporting service within Apple's background execution limits. iOS does not permit an Android-style always-running foreground service.
3. Add Face ID / Touch ID through iOS LocalAuthentication and include the required privacy usage description.
4. Add iOS-specific location sharing with explicit permission and accurate foreground/background capability disclosures.
5. Implement iOS remote-screen sharing using Apple's ReplayKit user-consent flow. Do not promise silent screen capture or remote device control.
6. Add push notifications with APNs for invitations and security events.
7. Add universal links / OAuth callback handling and verify Google sign-in on physical iPhones.
8. Add an Apple signing certificate, provisioning profile and App Store Connect configuration to create a signed IPA and submit it.

## Release distinction
The workflow produces unsigned engineering-validation artifacts. It does not create an installable, signed App Store IPA and does not publish the app. Normal device distribution and App Store submission require Apple signing/provisioning and the relevant Apple Developer account setup.

## Safety and privacy
iOS capabilities must be opt-in and visible. No silent screen recording, covert location tracking, bypassing iOS permissions, or remote wipe should be represented as supported.
