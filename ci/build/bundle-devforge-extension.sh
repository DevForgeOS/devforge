#!/usr/bin/env bash
set -euo pipefail

# DevForgeOS ships its assistant extension with the editor. Use the product's
# existing VSIX builders so the internal and customer builds retain their
# established diagnostics boundary and dependency notices.
cd "$(dirname "$0")/../.."
destination=${1:?Expected the extension destination}
if [ "$(basename "$destination")" != devforge ] || [ -L "$destination" ]; then
  echo 'Expected a non-symlink extension directory named devforge' >&2; exit 1
fi
source_dir="$PWD/product/devforge"
test -f "$source_dir/package-lock.json"
command -v unzip >/dev/null || { echo 'unzip is required to bundle DevForge' >&2; exit 1; }
version=$(node -p "require('./product/devforge/apps/vscode-extension/package.json').version")
flavor=${DEVFORGE_INTERNAL_BUILD:-0}
case "$flavor" in 0|1) ;; *) echo 'DEVFORGE_INTERNAL_BUILD must be 0 or 1' >&2; exit 1;; esac
(
  cd "$source_dir"
  npm ci --no-audit --no-fund
  if [ "$flavor" = 1 ]; then
    npm run vscode:package:internal
  else
    npm run vscode:build
    npm run vscode:package
  fi
)
if [ "$flavor" = 1 ]; then archive="$source_dir/work/devforge-internal-$version.vsix"; else archive="$source_dir/work/devforge-$version.vsix"; fi
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
unzip -q "$archive" 'extension/*' -d "$tmp"
test -f "$tmp/extension/package.json"
test -f "$tmp/extension/dist/extension.cjs"
mkdir -p "$destination"
if [ -n "$(ls -A "$destination")" ]; then
  test -f "$destination/package.json" || { echo 'Refusing to replace an unknown extension directory' >&2; exit 1; }
  node -e 'const p=require(process.argv[1]); if(p.publisher!=="EonsofStupid" || !["devforge", "devforge-internal"].includes(p.name)) process.exit(1)' "$(cd "$destination" && pwd)/package.json"
fi
rsync -a --delete "$tmp/extension/" "$destination/"
