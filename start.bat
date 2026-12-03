@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo TezExpress ishga tushmoqda...
start "" http://localhost:8000
where py >nul 2>nul && (py -3.14 server.py) || (python server.py)
pause
