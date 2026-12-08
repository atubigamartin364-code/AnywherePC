# Tauri desktop application

This directory contains the native Tauri v2 shell for AnywherePC.

- `src/main.rs` registers the deep-link, single-instance and system URL opener plugins.
- `tauri.conf.json` registers the `anywherepc://` desktop callback scheme.
- `capabilities/default.json` grants the main window only the required deep-link and HTTPS URL-opening permissions.
- The frontend remains in `../www` and is built into `../dist`.

Google OAuth uses the system browser and a PKCE authorization-code callback at `anywherepc://auth/callback`. Add that exact callback to Supabase Authentication > URL Configuration > Redirect URLs before enabling desktop Google sign-in. Never embed a Supabase service-role key or signing secret in this client.

Build from the repository root with `npm install`, then `npm run desktop:dev` or `npm run desktop:build`. The CI build validates the web frontend, browser extension JavaScript, Windows agent Python source and Supabase Edge Function types before packaging the desktop clients.
