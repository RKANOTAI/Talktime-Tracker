@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Installez Node.js 22 ou une version plus recente depuis https://nodejs.org/
  pause
  exit /b 1
)
node -e "if(Number(process.versions.node.split('.')[0])<22)process.exit(1)"
if errorlevel 1 (
  echo Node.js 22 minimum est necessaire.
  pause
  exit /b 1
)
if not exist "node_modules\obs-websocket-js\package.json" (
  echo Installation des dependances JavaScript...
  call npm.cmd ci --omit=dev --ignore-scripts --no-fund
  if errorlevel 1 (
    echo Installation impossible. Verifiez votre connexion Internet.
    pause
    exit /b 1
  )
)
node scripts/launch.js
if errorlevel 1 pause
