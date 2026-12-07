# AnywherePC global cloud architecture

## Operating model

AnywherePC is a cloud-hosted product. The owner's HP laptop, Android phone, and any customer's computer or phone are endpoint devices only. None is the central server.

- **Public website:** GitHub Pages serves the static dashboard and web client.
- **Identity and data:** Supabase Auth and PostgreSQL store accounts, device ownership, device records, invitations, commands, activity summaries, and remote-session metadata.
- **Cloud APIs:** Supabase Edge Functions validate device tokens and receive heartbeat telemetry, process queued commands, and serve reminder, location, activity, and AI-tutor requests.
- **Device agents:** each Windows/Android endpoint sends its own heartbeat directly to the cloud. One endpoint going offline must not stop any other endpoint or the cloud.
- **Remote screen sharing:** WebRTC media is endpoint-to-endpoint when network conditions permit. Signalling is cloud-hosted; TURN relay configuration is required for reliable connectivity on restrictive NATs. A laptop must not be used as a relay/server.

## Availability monitoring

The public health endpoint is:

https://eaacprilevlxphhipldr.supabase.co/functions/v1/anywherepc-health

It checks that the Edge Function is running and that it can query the device registry. It deliberately returns no account, device, token, or customer data.

GitHub Actions workflow `.github/workflows/cloud-availability.yml` runs every five minutes on GitHub-hosted runners and checks both the public website and the cloud health endpoint. It can detect outages and retain a run history without using the owner's computer.

## Heartbeat and online status

Each agent sends telemetry on its own schedule (currently approximately every 60 seconds). The dashboard treats a device as online only while its last heartbeat is within the configured freshness window; the current UI uses two minutes. A powered-off device, a device without internet, or an agent/service stopped by the operating system cannot send live telemetry and must eventually appear offline.

Cloud health and device heartbeat are separate signals:
- Cloud healthy + device offline means the platform is reachable but that endpoint is not reporting.
- Cloud degraded means the cloud API/database health check failed.
- A successful CI monitor run is evidence of reachability at that check time, not a contractual uptime guarantee.

## Required launch controls

1. Keep Supabase service-role/secret keys server-side only. Never bundle them in web assets, Android APKs, Windows agents, or Git history.
2. Keep Row Level Security enabled and verify owner/participant checks on every user-facing table and RPC.
3. Use per-device random tokens, store only token hashes in the database, and support revocation/rotation.
4. Require local user consent for location, screen capture, usage history, and privileged device actions.
5. Configure a production TURN provider using server-side short-lived credentials before promising global screen-stream reliability.
6. Configure GitHub repository notifications for failed availability-monitor runs; GitHub Actions records failures but does not itself guarantee an SMS/on-call alert.
7. Review Supabase security and performance advisors, backups, compute sizing, quotas, and billing before public commercial launch.

## Important limits

This architecture removes dependency on the owner's laptop as a server. It does not make individual devices online while powered off, guarantee uninterrupted internet, or provide multi-region database failover by itself. Production uptime, backup retention, incident response, and paid support depend on the selected hosting plan and separately configured operational controls.
