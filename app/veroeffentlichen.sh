#!/bin/bash
# Baut die App und stellt sie auf GitHub Pages (Zweig gh-pages).
set -euo pipefail
cd "$(dirname "$0")"
npm run build
ZIEL=$(git remote get-url origin)
NAME=$(git config user.name)
MAIL=$(git config user.email)
STAND=$(git rev-parse --short HEAD)
ORDNER=$(mktemp -d)
trap 'rm -rf "$ORDNER"' EXIT
cp -R dist/. "$ORDNER"
touch "$ORDNER/.nojekyll"
cd "$ORDNER"
git init -q -b gh-pages
git config user.name "$NAME"
git config user.email "$MAIL"
git add -A
git commit -qm "Stand $STAND"
git push -qf "$ZIEL" gh-pages
echo "Veröffentlicht: $STAND"
