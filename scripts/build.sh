#!/usr/bin/env bash
# 配布用 zip を dist/ に作成する
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./manifest.json').version")
mkdir -p dist
OUT="dist/ubiup-${VERSION}.zip"
rm -f "$OUT"
zip -qr "$OUT" manifest.json _locales icons src -x '*.DS_Store'
echo "$OUT"
