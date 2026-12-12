@echo off
setlocal
echo 1. Standard overlay and chat tab
echo 2. Also create the optional embedded title bar shortcut (private debugging pipe)
choice /c 12 /n /m "Choose 1 or 2: "
if errorlevel 3 exit /b 1
set "MODE=Overlay"
if errorlevel 2 set "MODE=Embedded"
powershell.exe -NoProfile -File "%~dp0scripts\install.ps1" -Mode %MODE%
if errorlevel 1 (echo See docs\installation.md for help. & pause & exit /b 1)
pause