@echo off
rem TezExpress kodini tezexperes.uz domeniga yuklaydi (ma'lumotlar o'zgarmaydi).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy\oracle\deploy.ps1" %*
pause
