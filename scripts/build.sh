#!/usr/bin/env bash
# 配布用 zip を dist/ に作成する
#   bash scripts/build.sh             → ストア提出用（manifest に key なし。直接インストールには使わない）
#   bash scripts/build.sh --sideload  → 直接インストール用（manifest に公開鍵 key を入れ、
#                                        どこから読み込んでも拡張機能 ID が CRX 版と同じになる）
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./manifest.json').version")
mkdir -p dist
if [[ "${1:-}" == "--sideload" ]]; then
  OUT="dist/ubiup-${VERSION}-sideload.zip"
  TMP=$(mktemp -d)
  cp -r manifest.json _locales icons src "$TMP/"
  node -e "
    const fs = require('fs');
    const p = process.argv[1] + '/manifest.json';
    const m = JSON.parse(fs.readFileSync(p, 'utf8'));
    m.key = fs.readFileSync('scripts/sideload-key.pub.b64', 'utf8').trim();
    fs.writeFileSync(p, JSON.stringify(m, null, 2) + '\n');
  " "$TMP"
  rm -f "$OUT"
  (cd "$TMP" && zip -qr - manifest.json _locales icons src) > "$OUT"
  rm -rf "$TMP"
else
  OUT="dist/ubiup-${VERSION}-store.zip"
  rm -f "$OUT"
  zip -qr "$OUT" manifest.json _locales icons src -x '*.DS_Store'
fi
echo "$OUT"
