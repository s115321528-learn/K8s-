@echo off
setlocal
cd /d "%~dp0"
node --test tests/frontend.check.mjs
exit /b %errorlevel%
