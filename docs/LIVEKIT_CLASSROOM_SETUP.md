# AnywherePC LiveKit classroom setup

The live classroom uses LiveKit Cloud as its WebRTC Selective Forwarding Unit (SFU). The lecturer publishes one camera/microphone stream; enrolled students subscribe to it. Students join as receive-only viewers until the lecturer grants an individual student permission to publish.

## Required service configuration

1. Create a LiveKit Cloud project at https://cloud.livekit.io/.
2. Copy the project's WebSocket URL (normally `wss://....livekit.cloud`), API key, and API secret from its project credentials.
3. In the Supabase Dashboard for project `eaacprilevlxphhipldr`, open **Edge Functions → Secrets**:
   https://supabase.com/dashboard/project/eaacprilevlxphhipldr/functions/secrets
4. Add these three secrets exactly:
   - `LIVEKIT_URL` = the project's secure WebSocket URL
   - `LIVEKIT_API_KEY` = the LiveKit API key
   - `LIVEKIT_API_SECRET` = the LiveKit API secret
5. Never place the API secret in website code, Android assets, Windows app files, GitHub commits, or a chat message. The `livekit-token` Edge Function signs short-lived participant tokens server-side.

## Troubleshooting: “invalid API key for domain”

This error means the API key presented in the short-lived participant token is not accepted by the LiveKit server URL. The most common cause is mixing credentials from different LiveKit projects. In the LiveKit Cloud project selected for this classroom, copy its WebSocket URL, API key and API secret together, then replace all three Supabase Edge Function secrets (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`) with that same project's values. Do not change only the URL or only the key. Redeploy/restart the `livekit-token` Edge Function if the platform requires it, then sign out/in to the classroom and retry. Never put the API secret in client code or send it in chat. If the error remains, check that the LiveKit project is active and that the URL is its WebSocket URL (`wss://…`), not its dashboard URL.

## Capacity

The application does not impose a 400-person room cap. LiveKit Cloud's current Build (free) plan has a default limit of 100 concurrent participants across the project, so it cannot host a 500-person lecture. LiveKit Cloud applies higher quotas on paid plans, but the exact quota for this project must be checked in its Usage and limits page before announcing 500 as supported. Upgrade the plan or request a quota increase if needed. Do not promise unlimited participants. See the official [LiveKit quotas and limits](https://docs.livekit.io/deploy/admin/quotas-and-limits/) and [pricing](https://livekit.com/pricing) pages.

## Classroom controls

- The lecturer starts the lecture, joins live video, then selects **Start camera & microphone**.
- Students join the lecture, then select **Join live video** to watch and listen.
- The lecturer can grant or revoke microphone/camera publishing permission for an individual active student. The student disconnects and reconnects live video to refresh the short-lived permissions.
- Questions, answers, attendance and marks remain in AnywherePC's Supabase classroom database.
- The older private one-to-one video call remains available separately.
- LiveKit video is not recorded automatically. Recording/egress must be separately configured with clear participant consent and storage controls.

## Validation before a 500-student lecture

Run a staged load test (25, 50, 100, 250, then 500 viewers) using test accounts and synthetic viewers, and check participant concurrency, packet loss, reconnect rates, CPU, bandwidth, and monthly egress. Do not run a 500-person test with real students without institutional approval and a confirmed plan quota.
