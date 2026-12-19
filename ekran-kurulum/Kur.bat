@echo off
chcp 65001 >nul
echo Asistan Yoklama - sunum bilgisayari kurulumu
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0kur.ps1"
echo.
pause
