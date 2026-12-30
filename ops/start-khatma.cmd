@echo off
rem Starts the KHATMA server + permanent tunnel watchdog in the background.
powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0keep-online.ps1"
