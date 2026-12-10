# AnywherePC Live Classroom — LiveKit Build (Free) Pilot Runbook

Status: pilot configuration guidance; not a capacity certification.

## Current LiveKit Build plan limits

Check the LiveKit Cloud **Usage & limits** page before every pilot because plan limits can change. Current published Build limits relevant to AnywherePC are:

- **100 simultaneous WebRTC participants total** across the LiveKit project, not 100 per room. Count lecturers, students and any other connected participants.
- **5,000 WebRTC participant-minutes per calendar month**. Every connected person consumes one participant-minute per minute connected.
- **50 GB downstream data transfer per calendar month**. Audio/video tracks and data packets contribute.
- Free allowances are hard caps. When a cap is reached, new operations/connections can fail until the monthly reset. Unused allowance does not roll over. Free projects under the same LiveKit account share the free allowances.

Official references:
- https://docs.livekit.io/deploy/admin/quotas-and-limits/
- https://livekit.com/pricing

## Safe planning examples

The 100-person concurrency cap includes the lecturer:

- One room: maximum theoretical 99 students + 1 lecturer.
- Two rooms running at the same time must share the same 100-person project-wide cap. Example: 49 students + 1 lecturer in each room = 100 total.
- Sequential classes can reuse the concurrent capacity, but each person's connected time consumes participant-minutes.

Participant-minute examples:
- 100 total people × 25 minutes = 2,500 participant-minutes.
- Two sequential 25-minute classes, each with 99 students + 1 lecturer = 5,000 participant-minutes total.
- 50 total people × 50 minutes = 2,500 participant-minutes.

Do not plan to consume every last minute: allow for lecturers joining early, students reconnecting, test sessions and support checks. A safer two-class schedule at 99 students + 1 lecturer per class is 24 minutes each (4,800 participant-minutes), leaving 200 minutes for overhead.

## Bandwidth warning

The 50 GB downstream allowance may become the limiting factor before participant-minutes. Actual transfer depends on resolution, bitrate, adaptive subscriptions, audio/video activity, reconnects and how many tracks each participant receives. Measure actual usage in the LiveKit dashboard during small tests. Do not promise 99-student video classes until a real pilot demonstrates stable quality and acceptable data use.

## Required setup before video can work

1. Create a LiveKit Cloud project and keep it on the free Build plan.
2. Copy the project's WebSocket URL, API key and API secret.
3. In Supabase Edge Function secrets, set:
   - LIVEKIT_URL
   - LIVEKIT_API_KEY
   - LIVEKIT_API_SECRET
4. Deploy the existing `livekit-token` Edge Function with JWT verification enabled.
5. Never put the API secret in frontend code, GitHub commits, chat messages, or a public document.
6. Test lecturer publish, student subscribe, speaker grant/revoke, reconnect, and room disconnect.
7. Check LiveKit Usage & Limits before and after each test.

The current repository code already calls `livekit-token`; video remains unavailable until the three secrets are configured and the function is deployed. This runbook does not create a LiveKit account, configure Supabase secrets, deploy an Edge Function, or prove runtime capacity.

## Upgrade rule

Stay on Build/free while developing and running small pilots. Consider Ship ($50/month only if its current published price remains unchanged) only after there is a signed lecturer arrangement, students or sponsorship to cover costs, measured usage, and a clear operating budget. A paid plan is not unlimited; paid overages may be billed.
