@echo off
title Anesthesia Game - LAN Server
cd /d "%~dp0"
echo Starting LAN server, keep this window open...
echo.
python lan_server.py
echo.
echo Server stopped.
pause
