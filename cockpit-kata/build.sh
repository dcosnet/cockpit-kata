#!/usr/bin/env bash
# Build script for the cockpit-kata Cockpit module
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "[cockpit-kata] Building production bundle..."
./node_modules/.bin/webpack --mode production

if [[ -f dist/index.js ]]; then
  SIZE=$(du -sh dist/ | cut -f1)
  echo "[cockpit-kata] Build successful: ${SIZE}"
  echo "[cockpit-kata] Output: dist/index.js + dist/index.css"
else
  echo "[cockpit-kata] ERROR: Build failed — dist/index.js not found"
  exit 1
fi
