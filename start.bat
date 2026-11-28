@echo off
REM Free Sports TV launcher - no dependencies, no build step. Needs Node.js.
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed: https://nodejs.org & pause & exit /b 1)
echo Starting Free Sports TV on http://localhost:4760 ...
node dev-server.js --open
if errorlevel 1 pause
