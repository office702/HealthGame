@echo off
title HealthcareGame - Public Preview
cd /d "%~dp0"
python server\public_preview.py
if errorlevel 1 pause
