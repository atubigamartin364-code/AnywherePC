$ErrorActionPreference = "Stop"
$Agent = Join-Path $PSScriptRoot "anywherepc_windows_agent.py"
if (-not (Test-Path $Agent)) { throw "AnywherePC agent not found: $Agent" }
$Python = (Get-Command py.exe -ErrorAction Stop).Source
$Arguments = '-3.13 "' + $Agent + '"'
$Action = New-ScheduledTaskAction -Execute $Python -Argument $Arguments -WorkingDirectory $PSScriptRoot
$Trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$Principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited
$Settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName "AnywherePC Device Agent" -Action $Action -Trigger $Trigger -Principal $Principal -Settings $Settings -Description "User-approved AnywherePC device monitoring, reminders and optional activity summaries." -Force | Out-Null
Write-Host "AnywherePC will start when this Windows account signs in."
Write-Host "The user must remain signed in and the PC must be powered on for reminders."
