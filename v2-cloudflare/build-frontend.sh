#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ARCHIVE="$ROOT/frontend-source.tar.gz"

echo "Reassembling Biz Snapshot V2 frontend source..."
cat "$ROOT"/frontend-source.b64.part* | base64 --decode > "$ARCHIVE"
gzip -t "$ARCHIVE"
tar -xzf "$ARCHIVE" -C "$ROOT"

cd "$ROOT/frontend"
echo "Installing V2 frontend dependencies..."
npm install
echo "Building Biz Snapshot SA V2..."
npm run build
echo "V2 frontend build completed. Output: $ROOT/frontend/dist"
