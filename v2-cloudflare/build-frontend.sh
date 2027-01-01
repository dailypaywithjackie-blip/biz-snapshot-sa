#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
ARCHIVE="$ROOT/frontend-source.tar.gz"

echo "Reassembling Biz Snapshot V2 frontend source..."
cat "$ROOT"/frontend-source.b64.part* | base64 --decode > "$ARCHIVE"
gzip -t "$ARCHIVE"
tar -xzf "$ARCHIVE" -C "$ROOT"

# Ensure phones use the device viewport instead of a scaled desktop layout.
if [[ -f "$ROOT/frontend/index.html" ]]; then
  python3 - "$ROOT/frontend/index.html" <<'PY'
from pathlib import Path
import re, sys
path = Path(sys.argv[1])
html = path.read_text(encoding="utf-8")
if not re.search(r"""<meta[^>]+name=["']viewport["']""", html, re.I):
    html = re.sub(r'<head(\s*>)', r'\g<0>\n    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">', html, count=1, flags=re.I)
    path.write_text(html, encoding="utf-8")
PY
fi
echo "Applying the official Biz Snapshot SA 2.0 logo..."
mkdir -p "$ROOT/frontend/public"
base64 --decode "$ROOT/brand-assets/Biz-Snapshot-2.0-logo-C-Donker.webp.b64" > "$ROOT/frontend/public/biz-snapshot-sa-v2-logo.webp"

LOGIN_FILE="$ROOT/frontend/src/pages/LoginPage.jsx"
SHELL_FILE="$ROOT/frontend/src/components/AppShell.jsx"
STYLE_FILE="$ROOT/frontend/src/styles.css"

grep -qF '<div className="brand-mark large">BS</div>' "$LOGIN_FILE"
sed -i 's#<div className="brand-mark large">BS</div>#<img className="brand-logo-large" src="/biz-snapshot-sa-v2-logo.webp" alt="Biz Snapshot SA 2.0 logo" />#' "$LOGIN_FILE"

grep -qF '<div className="brand-mark">BS</div>' "$SHELL_FILE"
sed -i 's#<div className="brand-mark">BS</div>#<img className="brand-logo" src="/biz-snapshot-sa-v2-logo.webp" alt="Biz Snapshot SA 2.0 logo" />#g' "$SHELL_FILE"

if ! grep -qF '.brand-logo-large' "$STYLE_FILE"; then
  cat >> "$STYLE_FILE" <<'CSS'

/* Official Biz Snapshot SA 2.0 logo */
.brand-logo{width:48px;height:48px;object-fit:contain;display:block;flex-shrink:0}
.brand-logo-large{width:84px;height:84px;object-fit:contain;display:block;flex-shrink:0}
CSS
fi

if [[ -d "$ROOT/overrides/frontend/src" ]]; then
  echo "Applying V2 feature overlays..."
  cp -R "$ROOT/overrides/frontend/src/." "$ROOT/frontend/src/"
fi




# The app remembers the release it was built from and compares it with /version.json.
# Raise "version" in release.json to show customers the "new version" notice.
echo "Adding release information..."
python3 -m json.tool "$ROOT/release.json" > /dev/null
cp "$ROOT/release.json" "$ROOT/frontend/src/lib/release.json"
cp "$ROOT/release.json" "$ROOT/frontend/public/version.json"

cd "$ROOT/frontend"
echo "Installing V2 frontend dependencies..."
npm install
echo "Building Biz Snapshot SA V2..."
npm run build
echo "V2 frontend build completed. Output: $ROOT/frontend/dist"
