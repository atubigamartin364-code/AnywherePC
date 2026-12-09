# AnywherePC iOS signing setup

The repository now has a manually triggered workflow at `.github/workflows/sign-ios-ipa.yml`. It archives and exports a signed App Store Connect IPA on a GitHub-hosted macOS runner. It does not upload the IPA to TestFlight automatically.

## Required Apple account and signing assets

A paid Apple Developer Program membership is required for the App Store Connect distribution profile used by this workflow. In the Apple Developer account, create an App ID matching:

`com.dwsetechnologies.anywherepc`

Create an **Apple Distribution** certificate and an **App Store Connect** provisioning profile for that App ID. Export the certificate and private key together as a password-protected `.p12` file. Download the provisioning profile.

## Required GitHub Actions secrets

In the repository, open Settings → Secrets and variables → Actions → New repository secret. Add:

- `IOS_CERTIFICATE_BASE64`: Base64 text of the exported `.p12` file.
- `IOS_CERTIFICATE_PASSWORD`: Password used to protect that `.p12` file.
- `IOS_PROVISIONING_PROFILE_BASE64`: Base64 text of the downloaded `.mobileprovision` file.
- `IOS_TEAM_ID`: Apple Developer Team ID (10-character identifier).
- `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`: existing build-time app configuration secrets, if not already configured.

Generate base64 locally without uploading the raw certificate to the repository. On macOS/Linux use `base64 -i AppleDistribution.p12 | tr -d '\\n'` and `base64 -i profile.mobileprovision | tr -d '\\n'`. On Windows PowerShell use `[Convert]::ToBase64String([IO.File]::ReadAllBytes('AppleDistribution.p12'))` and the equivalent command for the profile. Paste the resulting Base64 strings directly into GitHub Secrets, never into chat, source files, issues, or commits.

## Run the workflow

Open Actions → **Sign AnywherePC iOS IPA** → Run workflow → select `anywherepc-integrated-upgrade` → Run workflow. If the required secrets and Apple assets are valid, the workflow uploads an artifact named `AnywherePC-Signed-iOS-IPA` containing `AnywherePC.ipa` and a SHA-256 checksum.

This workflow creates a signed IPA; it does not automatically upload to TestFlight. TestFlight upload requires an App Store Connect API key and a separate upload step. Installing and testing still requires access to a physical iPhone.

## Important

- Never send Apple ID passwords, 2FA codes, private keys, or certificate files in ChatGPT.
- Do not create or share signing certificates unless you control the Apple Developer team.
- A successful archive/export is not a substitute for physical-device testing.
- This workflow has not been executed with real signing assets. Until the required secrets exist, the manual run intentionally stops at the validation step.
