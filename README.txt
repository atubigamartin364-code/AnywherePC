ANYWHEREPC — PUBLIC BETA RELEASE NOTES
======================================

PRODUCT
- AnywherePC — YOUR DEVICES. ONE PLACE.
- Publisher: DWSE Technologies
- Founder & Developer: Atubiga Martin Awinpini
- Android application ID: com.dwsetechnologies.anywherepc
- Public website: https://atubigamartin364-code.github.io/AnywherePC/
- Public Android beta: https://github.com/atubigamartin364-code/AnywherePC/releases/download/android-beta/AnywherePC.apk
- Public product manual: https://atubigamartin364-code.github.io/AnywherePC/manual.html

CURRENT RELEASE STATE
- Website deployment: automated through GitHub Actions.
- Android: CI builds, signs and verifies the release APK and AAB; the public beta download is the single universal APK.
- Public Android beta: a successful branch build updates the android-beta GitHub prerelease with AnywherePC.apk. The universal APK is checked for package ID, version, signature validity and supported ABI libraries.
- Google Play production: NOT published. This remains a direct-distribution beta and still requires physical-device acceptance testing and Play Console review.
- Payments/subscriptions: NOT activated; no user should be charged.
- Remote screen sharing: experimental; requires physical-device and cross-network validation.
- A green CI build confirms compilation and automated checks, not complete real-device certification.

ANDROID HEARTBEAT
- The app automatically registers the Android installation and starts its heartbeat after a user signs in, using a stable installation ID and device-specific token.
- Notification permission is requested where required.
- Android battery optimisation and TECNO/OEM auto-start controls may still require the device owner to allow background operation.
- The phone must be powered, online and not force-stopped. Android may suspend background work under manufacturer power policies.
- The dashboard marks a device online only when a heartbeat is within its two-minute freshness window.

WINDOWS AGENT
- Windows monitoring is a separate local agent. It requires a registered Windows device, device token, network access and the agent process running.
- Windows 10/11 uses the current installer; Windows 7 is a legacy compatibility path and is not recommended for internet-connected use.
- Automatic start can be installed from the supplied script after first-run setup.
- The monitoring agent does not implement remote keyboard/mouse control or Windows remote wipe.

PRIVACY / DEVICE CAPABILITIES
- One-time location sharing is user-initiated. Android Lost-device Recovery can run continuous location/Bluetooth reporting only after the owner starts it on the target phone, grants permissions and keeps its visible foreground-service notification active. A stolen-device report does not silently start recovery; stale/offline locations must be labelled with capture time and accuracy.
- Activity Centre is category-based and opt-in. Android app timeline/screen time requires Usage Access; Windows foreground-process summaries require separate local consent and an enabled account preference. Continue Anywhere can save supported page visits and links; saved AI chats and cloud-file records can be reopened from workspace history. Activity events and Windows summaries have seven-day cleanup.
- Activity Centre is not a full phone recorder. It does not capture calls, SMS contents, OTPs, passwords, keystrokes, notification text, screenshots, audio/video contents or automatic access to every file. Unsupported categories remain disabled.
- Screen capture requires explicit local operating-system approval and a visible session.
- Device lock/wipe actions depend on OS support, local permissions and on-device confirmation. Do not claim that a remote wipe completed until the target confirms it.
- Cloud storage and EduVault uploads are user-initiated and account-scoped. EduVault submissions remain private pending review.
- PDF tools support local PDF preview/print, text-to-PDF, PNG/JPEG/WebP image conversion and multi-page PDF creation from user-selected camera/gallery images. OCR, PDF editing, compression, Office conversion and PDF-to-image rendering are not included.

AI TUTOR
- EduVault supports a server-side Gemini or OpenAI provider.
- Add a Google AI Studio GEMINI_API_KEY as a Supabase Edge Function secret. The default primary model is gemini-3.8-flash; on transient overload or quota errors the function can fall back to gemini-3.5-flash-lite. GEMINI_MODEL and GEMINI_FALLBACK_MODEL may be configured server-side.
- No API key is shipped in the browser, source repository or APK. If no key is configured, live AI tutoring is unavailable.
- The tutor can retrieve scholarly metadata/abstracts from OpenAlex, Crossref and Europe PMC; this does not guarantee access to a full paper or authentic examination archive.
- The current account limit is 30 successful AI requests per rolling 24 hours. Provider free-tier quotas, availability and terms may change. No unlimited or paid usage is assumed.

SECURITY / OPERATIONS
- Supabase Row Level Security is enabled on application tables. SECURITY DEFINER RPCs include authentication and owner/recipient checks and a fixed search_path; review authorization before changing grants.
- Supabase security review still flags leaked-password protection as disabled. Enable it in Supabase Auth password security settings.
- Keep service-role keys and provider API keys in server-side secrets only. Never put them in Vite environment variables, browser code or Android assets.
- Test Google sign-in only after the provider is configured. Existing account login must remain available.
- The EduVault archive starts empty; only approve and publish papers with a verified source and lawful sharing rights.

ANDROID BUILD / PUBLIC BETA
- Push to anywherepc-integrated-upgrade.
- GitHub Actions runs npm audit, web build, JavaScript checks, Windows-agent syntax check, Android lint, debug APK assembly and release AAB compilation.
- A successful build uploads a 14-day Actions artifact and updates the public prerelease at:
  https://github.com/atubigamartin364-code/AnywherePC/releases/tag/android-beta
- Permanent latest beta download:
  https://github.com/atubigamartin364-code/AnywherePC/releases/download/android-beta/AnywherePC.apk

GOOGLE PLAY PRODUCTION GATES
1. Generate and protect a production signing/upload key; never commit it.
2. Build and test a signed release AAB.
3. Test install, sign-in, auto-registration, heartbeat, permissions, battery behaviour, location consent, activity opt-in, commands, sharing, storage and recovery on supported physical devices.
4. Complete privacy policy, Data safety, content rating, target audience, app access and developer identity declarations.
5. Configure a verified Google Play developer account and submit for review.
6. Do not activate billing until server-side payment verification, Google Play Billing (where applicable), owner exemption, subscription lifecycle and refund/cancellation controls are implemented and tested.

KNOWN LIMITATIONS
- The current direct download is a signed Android beta, not a Google Play production release.
- Native WebRTC sender and cross-network streaming remain experimental; TURN may be needed.
- The cloud cannot send heartbeats from a powered-off or disconnected device.
- The system does not silently record all device activity or bypass OS security/consent.
- Subscription and payment processing are not enabled.
- Physical device tests and owner actions are still required for installation, permissions, account-provider configuration and API secrets.
