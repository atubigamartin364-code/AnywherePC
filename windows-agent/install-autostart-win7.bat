@echo off
setlocal
set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
if not exist "%STARTUP%" mkdir "%STARTUP%"
set "LAUNCHER=%STARTUP%\AnywherePC Agent.bat"
> "%LAUNCHER%" echo @echo off
>> "%LAUNCHER%" echo cd /d "%~dp0"
>> "%LAUNCHER%" echo start "AnywherePC Agent" /min py -3.8 "%~dp0anywherepc_windows_agent.py"
echo Added AnywherePC agent to this Windows user's Startup folder:
echo %LAUNCHER%
echo Remove that file from Startup to disable automatic launch.
pause
