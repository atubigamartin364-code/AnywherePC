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

## Capacity

The application does not impose a 400-person room cap. LiveKit Cloud applies project-level concurrency and usage quotas, which vary by plan and are visible in the LiveKit project's Usage and limits page. A target of 500 concurrent viewers must be checked against the actual project's quota and network/egress usage before announcing it as supported. Do not promise unlimited participants.

## Classroom controls

- The lecturer starts the lecture, joins live video, then selects **Start camera & microphone**.
- Students join the lecture, then select **Join live video** to watch and listen.
- The lecturer can grant or revoke microphone/camera publishing permission for an individual active student. The student disconnects and reconnects live video to refresh the short-lived permissions.
- Questions, answers, attendance and marks remain in AnywherePC's Supabase classroom database.
- The older private one-to-one video call remains available separately.
- LiveKit video is not recorded automatically. Recording/egress must be separately configured with clear participant consent and storage controls.

## Validation before a 500-student lecture

Run a staged load test (25, 50, 100, 250, then 500 viewers) using test accounts and synthetic viewers, and check participant concurrency, packet loss, reconnect rates, CPU, bandwidth, and monthly egress. Do not run a 500-person test with real students without institutional approval and a confirmed plan quota.
