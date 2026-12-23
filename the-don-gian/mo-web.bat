@echo off
title The bong da - giu cua so nay mo khi dung web
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo [LOI] Khong tim thay Node.js. Cai ban LTS tai https://nodejs.org roi chay lai.
  pause
  exit /b
)
start "" /min cmd /c "timeout /t 2 >nul & start http://localhost:3001"
node server.js
echo.
echo Web da dung.
pause
