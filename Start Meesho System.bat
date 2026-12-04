@echo off
title Meesho Order & Photo System
cd /d "%~dp0"
echo Starting Meesho Order & Photo System on http://localhost:3456 ...
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3456"
node server/index.js
pause
