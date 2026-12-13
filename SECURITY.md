# AnywherePC Security Policy

DWSE Technologies treats account credentials, device credentials, location data, classroom records and recovery data as sensitive.

## Never commit or publish

- Supabase `service_role` keys, JWT signing secrets, database passwords or privileged access tokens.
- Gemini, LiveKit, payment-provider or other server-side API secrets.
- Android release keystores, Windows signing certificates/private keys, certificate passwords or recovery codes.
- User passwords, password-reset links, session tokens, device-agent tokens or private customer data.

The Supabase anon/publishable key is designed to be present in client applications. It is not an authorization boundary: Row Level Security (RLS), database grants and server-side role checks must protect every table and privileged operation.

## If a credential is exposed

1. Revoke or rotate it at the issuing provider immediately. Deleting a line or a Git commit does not invalidate a leaked credential.
2. Revoke affected device tokens and user sessions where supported.
3. Inspect repository history, Actions logs, releases, artifacts and deployed bundles for copies.
4. Remove the exposed value from Git history only after rotation; coordinate the rewrite with collaborators.
5. Review provider audit logs and database access logs for unexpected use.
6. Store replacement values only in provider-managed secrets or protected GitHub Actions secrets.

Never paste credentials into an issue, chat, screenshot, source file or ordinary admin form.

## Required controls

- Keep Supabase service-role credentials exclusively in trusted server-side Edge Function secrets.
- Enforce RLS on every exposed table and test both owner and non-owner access.
- Verify the authenticated user and resource ownership for every privileged operation.
- Treat device-agent tokens as bearer credentials: store only their hashes server-side, transmit over TLS, scope them to one registered device, and support revocation.
- Require explicit user consent for location recovery, screen capture, device administration and relationship sharing.
- Keep remote wipe behind a separate, explicit confirmation on the affected device.
- Use least-privilege GitHub Actions permissions and protected repository secrets.
- Review the Security Audit workflow before releasing.

## Reporting

Report suspected vulnerabilities privately to the repository owner. Do not publish exploit details or live credentials in public issues.
