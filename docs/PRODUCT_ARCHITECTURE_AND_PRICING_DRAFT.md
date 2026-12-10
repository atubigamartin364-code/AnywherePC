# AnywherePC product architecture and draft pricing

Status: planning document; prices below are proposals, not a live payment offer. Existing subscription rows are configured in Supabase, but billing must not be enabled until a payment provider, webhook signature verification, entitlement enforcement, refunds, receipts and customer support flows are tested.

## Modular upgrade architecture

- Keep user-facing features as independent modules under `www/src/`, with a small bootstrap/feature registry. A feature should expose an `init(client, context)` entry point and clean up timers, DOM listeners and Realtime channels when hidden or signed out.
- Keep Android-only capabilities in Capacitor plugins under `android/app/src/main/java/com/dwsetechnologies/anywherepc/`. Web fallbacks must explain when an OS permission or native API is unavailable.
- Keep Windows monitoring in `windows-agent/`; the Windows desktop shell is a Tauri application and must not be confused with the separate background monitoring agent.
- Add database changes as new, additive, versioned migrations. Do not rewrite deployed migrations or drop/rename existing columns as part of ordinary feature upgrades.
- Prefer nullable columns, safe defaults, new tables, versioned RPC contracts and feature flags. Deploy schema compatibility before shipping clients that depend on it.
- Every new table in the exposed `public` schema needs explicit grants and RLS policies. Every SECURITY DEFINER function needs a fixed search_path, explicit execute grants, and an authorization check inside the function.
- Use account entitlements and server-side checks for premium features. Hiding a button in the client is not authorization.
- Preserve user data during upgrades. Any retention cleanup or deletion must be scoped to the owning account and documented in the UI.

## Attendance and ExamGuard behaviour

- Attendance is recorded when a verified participant begins an active assessment. The database records the server-side check-in time, check-out time and elapsed minutes.
- A lecturer-configured grace period determines present versus late. The default is 10 minutes; the lecturer can configure 0–180 minutes.
- Default attendance marks are full marks for on-time attendance and half marks for late attendance. The lecturer can review and adjust status and marks.
- Focus/blur indicators record that a student focused or left an answer field; they do not collect keystrokes or answer contents. Clipboard events are limited to the secure assessment answer fields. A hidden page does not prove which app was opened or that AI was used.
- Location is only available when a student explicitly consents and the device shares a valid location. It is not an attendance prerequisite or silent location tracker.
- ExamGuard indicators are evidence for lecturer review, not automatic findings of misconduct.

## Draft personal pricing (GHS)

| Plan | Monthly | Yearly | Draft positioning |
|---|---:|---:|---|
| Personal Free | 0 | 0 | One device, 250 MB cloud storage, 10 AI requests/day, 7-day health history |
| Personal Plus | 20 | 200 | Up to 3 devices, 5 GB storage, 50 AI requests/day, advanced analytics |
| Personal Professional | 40 | 400 | Up to 5 devices, 20 GB storage, 100 AI requests/day, priority support |
| Personal Premium (proposed) | 60 | 600 | Proposed: up to 10 devices, 50 GB storage, 250 AI requests/day, extended history, priority support and premium productivity tools |

## Draft institutional pricing (GHS)

| Plan | Monthly | Yearly | Draft positioning |
|---|---:|---:|---|
| School Starter | 150 | 1,500 | Up to 5 members, 15 devices, 50 GB storage, 50 AI requests/day |
| School Professional | 350 | 3,500 | Up to 15 members, 50 devices, 200 GB storage, 150 AI requests/day, priority support |
| Enterprise | Custom quote | Custom quote | Custom member/device limits, storage, support and contract terms |

## Commercial launch gates

1. Validate cloud, AI, storage, payment-provider, support and tax costs against actual usage.
2. Confirm whether prices include applicable Ghana taxes and whether annual billing is discounted.
3. Integrate a Ghana-supported payment provider with server-verified webhooks, idempotency, refunds and payment reconciliation.
4. Enforce entitlements server-side and test upgrade, downgrade, expiry, cancellation and failed-payment paths.
5. Publish terms, privacy notices, refund policy and support contact before charging users.

No new price in this document has been activated in the subscription database.
