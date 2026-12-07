@echo off
setlocal
title AnywherePC Windows Agent Setup
cd /d "%~dp0"

echo ==========================================
echo   AnywherePC - Windows 10/11 Agent Setup
echo   DWSE Technologies
echo ==========================================
echo.

py -3.13 --version >nul 2>&1
if errorlevel 1 (
  echo ERROR: Python 3.13 was not found.
  echo Install Python 3.13 64-bit and enable the Python Launcher.
  pause
  exit /b 1
)

echo Installing required Python packages...
py -3.13 -m pip install --upgrade pip
if errorlevel 1 (
  echo ERROR: Could not update pip.
  pause
  exit /b 1
)

py -3.13 -m pip install -r requirements.txt
if errorlevel 1 (
  echo ERROR: Dependency installation failed.
  pause
  exit /b 1
)

echo.
echo Starting AnywherePC. Keep this window open while monitoring runs.
echo The device token is entered privately and saved in Windows Credential Manager.
echo Choose N when asked about Activity History to keep it disabled.
echo.
py -3.13 anywherepc_windows_agent.py

echo.
echo AnywherePC agent stopped.
pause
