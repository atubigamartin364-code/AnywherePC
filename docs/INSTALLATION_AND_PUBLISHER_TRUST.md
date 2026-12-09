# AnywherePC installation and publisher trust

## Android

- Install the release APK from the official DWSE AnywherePC GitHub release.
- Android may ask whether the browser or file manager is allowed to install apps. This is Android's per-source **Install unknown apps** permission for sideloaded APKs; it is not an AnywherePC authentication bypass.
- If you choose to proceed, allow installation only for the trusted source you used, install the APK, then turn that source permission off again if you prefer.
- Do not disable Play Protect or Android security checks.
- The APK is signed by the configured release signing key. A signed APK proves package integrity and signer continuity; it does not make a sideloaded APK a Play Store app.
- After installation, sign in using the configured AnywherePC authentication provider. Device registration, account ownership, organization membership, and device tokens remain enforced. Never share a device token or service-role key.

## Windows

- Extract the official AnywherePC Windows x64 ZIP and run `Install-AnywherePC.ps1` using PowerShell.
- The official build embeds only the DWSE Supabase project URL and public publishable/anon key. On first launch, provide the registered Windows device UUID and its device token generated from the authenticated AnywherePC dashboard. This removes manual cloud-project setup without removing sign-in, ownership, or per-device authorization.
- Device tokens are stored in Windows Credential Manager. Never enter a Supabase service-role key or your account password into the agent.
- If Windows displays **Unknown Publisher**, the executable is not signed by a certificate Windows currently trusts. The GitHub Actions workflow supports Authenticode signing when DWSE supplies a publicly trusted code-signing certificate as `ANYWHEREPC_WINDOWS_SIGNING_CERT_B64` and `ANYWHEREPC_WINDOWS_SIGNING_CERT_PASSWORD`.
- A self-signed certificate, changing the executable name, or repackaging the ZIP does not remove SmartScreen reputation warnings. The publisher name and SmartScreen reputation depend on trusted code signing and distribution history.
- A trusted certificate identifies the verified publisher but does not guarantee an immediate SmartScreen pass; reputation builds over time. Microsoft says Store-distributed MSIX apps are re-signed by Microsoft and avoid SmartScreen download warnings. Until then, review the source and download only from the official DWSE release. Do not turn off SmartScreen or antivirus protection to install the beta.

## Important capability boundaries

- The Windows ZIP currently installs a console-based monitoring agent, not a signed MSI or full graphical desktop client.
- Android sideload permissions are controlled by Android. Only Google Play distribution can avoid the per-source sideload permission flow.
- Authentication and organization controls must remain enabled. A simpler installer must not silently enrol a device into an account or grant access to another person's devices.
