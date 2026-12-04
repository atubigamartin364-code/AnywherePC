ANYWHEREPC — WEBSITE + ANDROID APP PROJECT

WHAT THIS PACKAGE CONTAINS
- www/index.html: responsive AnywherePC homepage, login/create-account interface and device dashboard
- www/src/main.js: Supabase authentication and device telemetry dashboard logic
- Capacitor configuration for a native Android application
- GitHub Actions workflow to build a debug APK in the cloud
- GitHub Actions workflow to publish the website using GitHub Pages

IMPORTANT SECURITY
- The Supabase project URL is prefilled.
- You must enter your Supabase Publishable key (or legacy anon public key) in the app.
- Never use a Supabase Secret key or service_role key in a browser or APK.
- Keep Row Level Security enabled.
- This app is monitoring only; it does not provide remote control.

TERMUX QUICK START
1. Extract this ZIP into ~/anywherepc-app
2. cd ~/anywherepc-app
3. npm install
4. npm run dev
5. Open the local Vite address shown by Termux in Chrome.

ANDROID APK / WEBSITE ONLINE
The included GitHub Actions workflows build the APK and deploy the website after the project is uploaded to a GitHub repository. The APK workflow generates the Android wrapper in GitHub's cloud runner, so Android SDK installation on the phone is not required.

SUPABASE REQUIREMENTS
- Authentication enabled.
- Existing public device_records table with user_id and telemetry columns.
- RLS policies must restrict records to the authenticated owner.
- Account registration may require email confirmation depending on your Supabase Auth settings.

KNOWN SCOPE
- Device registration workflow is not added here because the exact device_records schema and INSERT policy have not yet been inspected.
- Existing monitoring agents and Edge Function are not modified by this package.
