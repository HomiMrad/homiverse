@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is missing. Install the LTS version from https://nodejs.org and start this file again.
  echo Chybi Node.js. Nainstalujte verzi LTS z https://nodejs.org a spustte soubor znovu.
  pause
  exit /b 1
)
if not exist node_modules call npm ci --omit=dev
if errorlevel 1 ( pause & exit /b 1 )
start "" cmd /c "timeout /t 8 >nul & start http://localhost:3000"
node dist/server.js
pause
