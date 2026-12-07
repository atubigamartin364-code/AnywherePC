# AnywherePC Windows agent auto-start installer
# Run once from an elevated or normal PowerShell window as the same Windows user.
$ErrorActionPreference = 'Stop'
$Agent = Join-Path $PSScriptRoot 'anywherepc_windows_agent.py'
if (-not (Test-Path $Agent)) { throw "Agent file not found: $Agent" }
$Python = (Get-Command py.exe -ErrorAction SilentlyContinue)
if (-not $Python) { throw "Python launcher 'py.exe' is not installed. Install Python 3 first." }
$PythonPath = $Python.Source
$TaskName = 'AnywherePC Device Monitoring'
$Action = New-ScheduledTaskAction -Execute $PythonPath -Argument ('-3 "' + $Agent + '"') -WorkingDirectory $PSScriptRoot
$Trigger = New-ScheduledTaskTrigger -AtLogOn -User ([System.Security.Principal.WindowsIdentity]::GetCurrent().Name)
$Principal = New-ScheduledTaskPrincipal -UserId ([System.Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$Settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Principal $Principal -Settings $Settings -Description 'Starts AnywherePC heartbeat and consented activity summaries after this user signs in.' -Force | Out-Null
Start-ScheduledTask -TaskName $TaskName
Write-Host 'AnywherePC auto-start is installed and the agent task has been started.'
Write-Host 'It will restart at each sign-in. The Windows user must be signed in; the PC must be powered on and connected.'
