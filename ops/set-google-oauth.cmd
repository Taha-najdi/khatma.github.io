@echo off
rem Enables Google sign-in on the KHATMA server (prompts for Client ID + Secret).
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0set-google-oauth.ps1"
echo.
pause
