#!/bin/bash
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Installez Node.js 22 minimum : https://nodejs.org/"
  exit 1
fi
if [ ! -d node_modules/obs-websocket-js ]; then
  npm ci --omit=dev --ignore-scripts --no-fund || exit 1
fi
node scripts/launch.js
