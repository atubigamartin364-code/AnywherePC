# AnywherePC Desktop

AnywherePC Desktop is the desktop client for DWSE Technologies. The desktop shell reuses the same Vite dashboard and Supabase account/device backend as the AnywherePC website and Android application.

## Supported build targets

The CI workflow builds native bundles on:
- Windows x64: NSIS/MSI installer formats supported by Tauri.
- macOS: application and DMG formats supported by Tauri.
- Linux: AppImage, DEB and RPM formats supported by Tauri.

Installers are CI beta artifacts. The Windows workflow supports Authenticode signing for the bundled agent and setup installer when DWSE configures `ANYWHEREPC_WINDOWS_SIGNING_CERT_B64` and `ANYWHEREPC_WINDOWS_SIGNING_CERT_PASSWORD` as GitHub Actions secrets. A trusted certificate displays a verified publisher name, but SmartScreen can still warn until publisher/file reputation accumulates. Microsoft Store MSIX distribution is the most reliable route to avoid SmartScreen download warnings. Download platform-specific artifacts from a successful **Build AnywherePC Desktop Apps** workflow run.

## Build locally

Requirements:
- Node.js 22 or later
- Rust stable toolchain
- Tauri v2 platform prerequisites (WebView2 on Windows, WebKit on macOS/Linux)
- On Linux, the WebKitGTK and system libraries listed in `.github/workflows/build-desktop.yml`

Commands:

```sh
npm ci
npm run desktop:dev
npm run desktop:build
```

The Vite build receives the public Supabase URL and publishable/anon key through `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. The Windows monitoring agent also receives these public project settings during CI packaging, so end users do not have to configure a Supabase project. Users still sign in through AnywherePC and must supply a device UUID and owner-issued device token when registering the Windows agent. Never use a Supabase service-role key in a desktop client, website, or APK.

## Feature scope and current limits

The desktop shell embeds the shared AnywherePC dashboard. Existing web modules provide account authentication, device inventory/telemetry, invitations and session workflows, secure session file transfer, screen-sharing UI, Activity Centre, study tools, support and the AI IT Assistant where their backend services and policies are configured.

Desktop-native integrations are not yet equivalent to Android native integrations. On Windows, the integrated installer bundles the monitoring agent. After sign-in, use **Install & start PC monitoring** on the registered Windows device to install it into the current Windows user profile, securely save its device token in Windows Credential Manager, start heartbeat monitoring, and register automatic startup at Windows sign-in. Activity History remains off by default. Windows remote screen capture is experimental and video-only. Native desktop monitoring, OS-level notifications, automatic updates, device commands, file transfer and remote access require platform-specific integration and acceptance tests before being described as fully supported.

Google OAuth and password recovery must be tested in the packaged desktop WebView against the project's configured Supabase redirect URLs. If OAuth redirects do not return to the app, desktop deep-link handling must be implemented before production use.

## Security and release status

- Supabase Row Level Security and Edge Function authorization remain mandatory.
- Remote access and screen sharing must require explicit approval by the device owner.
- The public Supabase publishable/anon key is not a secret; service-role keys, signing keys and user passwords must never be embedded in the app.
- Windows Authenticode signing is conditional on DWSE providing a publicly trusted code-signing certificate. Self-signed certificates do not remove SmartScreen reputation warnings. macOS notarization and platform-specific signing remain separate release gates.
- Installer upgrade/uninstall testing, auto-update signing, privacy review and physical-device acceptance tests remain production release gates.
- Windows 7 is not a supported Tauri target. Its separate legacy Python agent path is testing-only; Windows 7 is end-of-life.


## Desktop Google sign-in

The desktop client opens Google OAuth in the user's default browser and returns to the installed app through the `anywherepc://auth/callback` deep link using the Supabase PKCE code exchange. Add `anywherepc://auth/callback` to the Supabase project's Authentication URL Configuration > Redirect URLs before testing Google sign-in in packaged desktop builds. The app validates the callback scheme, host and path before exchanging the one-time authorization code. The PKCE verifier remains in the same desktop app profile; completing the flow in a different browser/profile is not supported.
