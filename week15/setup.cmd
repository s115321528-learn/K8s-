@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22 or newer, then reopen CMD.
  exit /b 1
)
node ops.mjs setup
exit /b %errorlevel%
