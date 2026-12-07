@echo off
setlocal
cd /d "%~dp0"
echo AnywherePC Windows 7 compatibility installer
echo --------------------------------------------
py -3.8 --version >nul 2>&1
if errorlevel 1 (
  echo Python 3.8.10 is required. Install Python 3.8.10 64-bit and enable the Python Launcher.
  echo Then run this installer again.
  pause
  exit /b 1
)
py -3.8 -m pip install -r requirements-win7.txt
if errorlevel 1 (
  echo Dependency installation failed. Check your internet connection and Python 3.8 installation.
  pause
  exit /b 1
)
echo.
echo Starting AnywherePC. Enter the Supabase URL, public key, Windows device UUID and device token when prompted.
py -3.8 anywherepc_windows_agent.py
pause
