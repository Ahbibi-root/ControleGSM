@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title Controle GSM - Pare-feu
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\firewall.ps1" %*
pause
endlocal
