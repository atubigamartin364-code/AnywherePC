# AnywherePC Windows Agent

AnywherePC provides a Windows monitoring agent for Windows 10/11. It sends device telemetry to the existing `device-heartbeat` Supabase Edge Function and polls supported owner-authorised commands and study reminders. It is a console-based beta agent, not yet a full graphical desktop client.

## Windows 10/11: packaged beta

Download the `AnywherePC-Windows-x64.zip` asset from the [Windows beta release](https://github.com/atubigamartin364-code/AnywherePC/releases/tag/windows-beta), extract it, then run `Install-AnywherePC.ps1` from PowerShell. The installer copies the standalone executable to `%LOCALAPPDATA%\Programs\AnywherePC`, creates a Start Menu shortcut, registers a per-user sign-in task, and starts the agent. No Python installation is required for this packaged build.

On first launch, enter:
- Supabase project URL
- Supabase publishable/anon key (never a service-role key)
- Registered Windows device UUID from the AnywherePC dashboard
- Device token generated for that Windows device

The device token is entered through hidden input and stored in Windows Credential Manager. The non-secret project URL, public key and device UUID are stored under `%LOCALAPPDATA%\AnywherePC`. Never enter your Supabase service-role key or your account password.

Use `Uninstall-AnywherePC.ps1` to remove the scheduled startup task and Start Menu shortcut. It deliberately retains the local configuration and stored credential. Delete those separately only if you intend to remove the device's local setup.

## Run from source instead

Requirements: Windows 10/11 and Python 3.13 (64-bit).

```powershell
py -3.13 -m pip install -r requirements.txt
py -3.13 .\anywherepc_windows_agent.py
```

For source installs, `install_autostart.ps1` can register a per-user scheduled task after the first successful setup.

## What the agent does

- Sends heartbeat telemetry approximately every 60 seconds (CPU, memory, storage, network, uptime and available battery information).
- Polls supported owner-authorised commands (refresh status, ring and lock screen).
- Polls due study reminders and displays Windows toast notifications on supported Windows versions.
- Activity History is optional and defaults to off. If enabled, it records foreground process names and estimated duration only; it does not collect window titles, messages, keystrokes, screenshots or document contents.

The PC must be powered on, connected to the internet and the Windows user session signed in. The app is not a Windows service and cannot report while the PC is shut down or the user session is unavailable.

## Windows 7 legacy path

Windows 7 is end-of-life and is not recommended for internet-connected daily use. The separate source-based compatibility path is for testing only on Windows 7 SP1 with current servicing-stack/TLS updates and Python 3.8.10 (64-bit):

```bat
install-win7.bat
```

The legacy path uses `requirements-win7.txt`. It is not the packaged x64 beta; modern PyInstaller builds are not promised to support Windows 7. The compatibility path does not make an outdated Windows 7 installation secure or guarantee Supabase connectivity.

## Experimental screen sharing

Screen sharing is a separate experimental sender, not included in the packaged agent. It requires `requirements-screen.txt`, a signed-in account, a matching active browser session and explicit approval at the Windows console for each session. It streams desktop video only; remote keyboard/mouse control is not implemented. Test with deployed Supabase RLS policies and a TURN relay before relying on it.

## Beta status

The package is unsigned and may trigger a Windows SmartScreen warning. It is not an MSI installer, not a graphical desktop app, and has not yet passed physical acceptance testing on your PC. Verify sign-in, telemetry, restart/startup, command approval and uninstall behavior before relying on it.
