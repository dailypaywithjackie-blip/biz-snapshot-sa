#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
ARCHIVE="$ROOT/frontend-source.tar.gz"

echo "Reassembling Biz Snapshot V2 frontend source..."
cat "$ROOT"/frontend-source.b64.part* | base64 --decode > "$ARCHIVE"
gzip -t "$ARCHIVE"
tar -xzf "$ARCHIVE" -C "$ROOT"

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



echo "===== FRONTEND DATA CLIENT FILES ====="
for SOURCE_FILE in "$ROOT/frontend/src/api/base44Client.js" "$ROOT/frontend/src/lib/api.js" "$ROOT/frontend/src/lib/AuthContext.jsx" "$ROOT/frontend/src/lib/BusinessContext.jsx" "$ROOT/frontend/src/pages/InvoicesPage.jsx" "$ROOT/frontend/src/pages/CustomersPage.jsx" "$ROOT/frontend/src/pages/SuppliersPage.jsx" "$ROOT/frontend/src/pages/SettingsPage.jsx" "$ROOT/frontend/src/pages/TithePage.jsx" "$ROOT/frontend/src/pages/BankImportPage.jsx"; do
  if [[ -f "$SOURCE_FILE" ]]; then
    echo "----- ${SOURCE_FILE#"$ROOT/"} -----"
    sed -n '1,280p' "$SOURCE_FILE"
  fi
done
echo "===== FRONTEND STORAGE / NETWORK REFERENCES ====="
grep -RInE --include='*.js' --include='*.jsx' --include='*.ts' --include='*.tsx' 'localStorage|sessionStorage|axios|createClient|base44|fetch|request|api|token|Authorization|VITE_' "$ROOT/frontend/src" 2>/dev/null | cut -c1-400 | head -n 180 || true

cd "$ROOT/frontend"
echo "Installing V2 frontend dependencies..."
npm install
echo "Building Biz Snapshot SA V2..."
npm run build
echo "V2 frontend build completed. Output: $ROOT/frontend/dist"
