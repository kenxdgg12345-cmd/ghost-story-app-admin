@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"
title Ghost Story App
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 18 or newer is required. Install Node.js once, then run this file again.
  start "" "https://nodejs.org/"
  pause
  exit /b 1
)
if not exist "node_modules\express" (
  echo Installing app dependencies for the first run...
  call npm install
  if errorlevel 1 (echo Dependency installation failed.& pause& exit /b 1)
)
if not exist "data\.google-client-id" (
  echo.
  echo Optional: paste your Google OAuth Web Client ID to enable Google sign-in.
  echo Press Enter to skip. This is only needed once.
  set /p GOOGLE_ID=Google Client ID: 
  if not "!GOOGLE_ID!"=="" (
    if not exist data mkdir data
    >"data\.google-client-id" echo !GOOGLE_ID!
  )
)
start "" http://localhost:3000
call npm start
pause
