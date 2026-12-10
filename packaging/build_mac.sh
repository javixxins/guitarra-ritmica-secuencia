#!/bin/bash
# Compila la .app y el .dmg de Mac.  Uso: packaging/build_mac.sh [versión] [sufijo-arquitectura]
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="${1:-1.0.0}"; ARCH="${2:-$(uname -m)}"
NAME="Guitarra Ritmica Secuencia"
export APP_VERSION="$VERSION"
python -m PyInstaller --noconfirm --clean --distpath dist --workpath build packaging/guitarra.spec
APP="dist/$NAME.app"
codesign --force --deep --sign - "$APP"          # firma ad hoc (necesaria en Apple Silicon)
STAGE="build/dmg"; rm -rf "$STAGE"; mkdir -p "$STAGE"
cp -R "$APP" "$STAGE/"
ln -s /Applications "$STAGE/Aplicaciones"
cp packaging/LEEME-Mac.txt "$STAGE/LÉEME - cómo abrirla.txt"
DMG="dist/GuitarraRitmicaSecuencia-$VERSION-Mac-$ARCH.dmg"
rm -f "$DMG"
hdiutil create -volname "Guitarra Rítmica Secuencia" -srcfolder "$STAGE" -ov -format UDZO "$DMG"
echo "$DMG"
