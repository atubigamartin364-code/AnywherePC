ANYWHEREPC — CONSOLIDATED INTEGRATION CANDIDATE

PROJECT
- Web dashboard: www/
- Supabase authentication, device telemetry, pairing and remote-session UI.
- Heartbeat agents: windows-agent/ and the separate Android/Termux agent.
- Android Capacitor wrapper and owner-approved MediaProjection capture.
- Windows monitoring agent and experimental WebRTC screen sender.

IMPORTANT: THIS IS A TEST CANDIDATE, NOT A VERIFIED PRODUCTION RELEASE
The Android native WebRTC sender and Windows WebRTC sender are experimental.
The project has not completed end-to-end testing between physical devices.
The Android build must pass in GitHub Actions before an APK is distributed.
WebRTC connectivity across different networks may require a properly configured
TURN relay. Do not put long-lived TURN credentials in browser code.

OWNER CONSENT AND SECURITY
- Android screen capture requires the Android system MediaProjection consent dialog.
- A persistent foreground notification remains visible and provides Stop sharing.
- Windows screen capture requires local console approval for each session.
- No stealth capture, unattended access, or remote keyboard/mouse injection is
  included in this candidate.
- Remote sessions must be approved by the device owner.
- Keep Supabase Row Level Security enabled. Use only the publishable/anon key
  in the web client. Never put service_role or secret keys in the APK or website.

BUILD THE ANDROID APK
1. Push this project to the GitHub branch anywherepc-integrated-upgrade.
2. Open the repository Actions tab.
3. Select “Build AnywherePC Android APK”.
4. Select “Run workflow” and choose anywherepc-integrated-upgrade, or push a
   commit to that branch to trigger the workflow automatically.
5. Wait for the workflow to finish successfully.
6. Open the successful run and download the artifact named AnywherePC-Android-APK.

The workflow installs Node.js, Java and Android SDK in GitHub's cloud runner,
builds the website, regenerates the Capacitor Android wrapper, restores the
custom native capture classes and manifest, then runs Gradle assembleDebug.
A successful build confirms compilation only; it does not prove live streaming.

TESTING CHECKLIST
1. Install the APK on the Android device and sign in.
2. Pair the device and confirm its heartbeat/telemetry still updates.
3. Create and approve a remote session from the owner account.
4. Tap Start Android capture and approve the Android system prompt.
5. From a second signed-in device, join that exact active session and view.
6. Confirm live video, stop sharing, revoke/stop the session, and confirm the
   Android foreground service stops.
7. Separately test the Windows sender on a Windows computer with local approval.
8. Test file transfer, session rejection, and session termination.

KNOWN LIMITATIONS
- Native Android WebRTC signaling/transport is experimental and has not been
  compiled or tested on a physical Android device in this environment.
- Android's current native sender uses public STUN only. Some networks need TURN.
- Windows streaming requires its optional dependencies from
  windows-agent/requirements-screen.txt and has not been end-to-end tested.
- Remote input/control is not implemented.
- Keep the existing heartbeat agent intact; it is independent of screen capture.

MANUALS AND BRAND
- Public product manual: https://<your-published-site>/manual.html (User Manual and Owner/Admin Manual).
- The public site and registration page retain the AnywherePC navy / mint background and responsive layout.
- Publisher brand: DWSE Technologies. Android application ID: com.dwsetechnologies.anywherepc.

RELEASE GATES — DO NOT SKIP
- Current workflow builds a DEBUG APK only. A Google Play production release needs a signed Android App Bundle (AAB), privately managed upload key, store listing, privacy policy, Data safety declarations, content/rating declarations, identity verification and Google review.
- Payment processing and subscriptions are NOT enabled in this candidate. No customer should be charged until a merchant account, server-side payment verification, Google Play Billing integration and owner-only admin controls have been implemented and tested.
- The owner premium exemption and subscription on/off switch are product requirements, not yet verified as enforced by server-side authorization.
- Review Supabase security advisors before launch. Current findings include public-schema SECURITY DEFINER RPC exposure, mutable function search_path, and leaked-password protection disabled. Review each function's authorization checks before changing grants.
- Device monitoring is independent of the owner's phone at the cloud-service level, but each monitored device still needs power, network and its local agent/foreground service. A device that stops reporting must show OFFLINE.
- See www/manual.html for current user and owner/admin instructions and known limitations.
