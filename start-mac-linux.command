#!/bin/sh
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null; then
  echo "Node.js is missing. Install the LTS version from https://nodejs.org and start this file again."
  echo "Chybí Node.js. Nainstalujte verzi LTS z https://nodejs.org a spusťte soubor znovu."
  exit 1
fi
[ -d node_modules ] || npm ci --omit=dev || exit 1
(sleep 8; open http://localhost:3000 2>/dev/null || xdg-open http://localhost:3000 2>/dev/null) &
exec node dist/server.js
