@echo off
setlocal
cd /d "%~dp0"
node tests/integration.mjs
exit /b %errorlevel%
