#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
: "${1:?Supply the path to the 10317 PDF}"
.venv/bin/python scripts/sequence.py
.venv/bin/python scripts/audit.py "$1"
.venv/bin/python scripts/solid.py
npm test
npm run offline
export APP_URL="file://$PWD/output/Brickplay.html"
npm run test:render
npm run test:controls
npm run test:speed
npm run test:inspect
npm run test:highlights
node scripts/evidence.mjs
.venv/bin/python scripts/report.py
