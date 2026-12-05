@echo off
setlocal
title HealthcareGame - Public Preview
cd /d "%~dp0"
python server\public_preview.py
set "preview_exit=%ERRORLEVEL%"
if not "%preview_exit%"=="0" pause
exit /b %preview_exit%
