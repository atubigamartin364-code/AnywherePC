# AnywherePC Windows Agent (monitoring foundation)

This agent sends Windows device telemetry to the existing `device-heartbeat` Supabase Edge Function every 60 seconds. It does **not** provide screen streaming or remote input control.

## Requirements
- Windows 10/11
- Python 3.10+
- A Windows device record already registered in the AnywherePC account
- Supabase project URL and publishable/anon key (never use a service-role key)

## Install and run
Open PowerShell in this folder:

```powershell
py -m pip install psutil
py .\anywherepc_windows_agent.py
```

Enter the Supabase URL, publishable/anon key, registered Windows device UUID, account email, and account password when prompted. The password is requested with hidden input and is not written to disk.

Optional configuration can be supplied through environment variables: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `ANYWHEREPC_DEVICE_ID`, `ANYWHEREPC_EMAIL`, and `ANYWHEREPC_INTERVAL`.

The agent is monitoring-only. It does not accept commands, capture the screen, or control keyboard/mouse. Those capabilities require a separate authenticated session protocol, visible user consent, and dedicated platform permission handling.

## Owner-approved Windows screen sharing (experimental)

Install the optional dependencies with `py -m pip install -r requirements-screen.txt`.
Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `ANYWHEREPC_EMAIL` (or enter them
when prompted), then run `py anywherepc_windows_screen.py`. Keep the process
open. Each active session requires a separate `y` approval at the Windows
console. The feature sends desktop video only; remote keyboard/mouse control is
not implemented. The browser viewer must create/join the active session first.

This is an experimental signaling path and needs testing with the deployed
Supabase RLS policies and a TURN server for networks that block direct ICE.

### Current signaling notes
The experimental sender now answers a viewer's offer, publishes its SDP answer,
and polls viewer ICE candidates while the session remains active. Screen capture
starts only after a separate console approval for that session. This is still
experimental: the Windows host, browser viewer, deployed RLS policies, and a
TURN relay must be tested together before relying on it. Stop with Ctrl+C to
close active peer connections.
