@echo off
setlocal
cd /d "%~dp0"
node ops.mjs serve
exit /b %errorlevel%
