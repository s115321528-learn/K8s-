@echo off
setlocal
cd /d "%~dp0"
node ops.mjs reset
exit /b %errorlevel%
