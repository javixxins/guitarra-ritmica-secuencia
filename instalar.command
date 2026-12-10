#!/bin/bash
# Instalación (sólo la primera vez): Python 3.10 + dependencias en .venv
cd "$(dirname "$0")" || exit 1
echo "==> Guitarra Rítmica Secuencia · instalación"
ok() { "$1" -c 'import sys; sys.exit(0 if (3,9) <= sys.version_info[:2] <= (3,11) else 1)' 2>/dev/null; }
PY=""
for c in python3.10 /usr/local/opt/python@3.10/bin/python3.10 /opt/homebrew/bin/python3.10 python3.11 python3.9 python3; do
  if command -v "$c" >/dev/null 2>&1 && ok "$c"; then PY="$c"; break; fi
done
if [ -z "$PY" ] && command -v brew >/dev/null 2>&1; then brew install python@3.10 && PY="$(brew --prefix)/bin/python3.10"; fi
[ -n "$PY" ] || { echo "Necesitas Python 3.10"; read -r -p "Intro para cerrar…" _; exit 1; }
[ -x .venv/bin/python ] || "$PY" -m venv .venv || exit 1
.venv/bin/python -m pip install -q --upgrade pip
.venv/bin/python -m pip install --prefer-binary -r requirements.txt || { read -r -p "Falló. Intro para cerrar…" _; exit 1; }
.venv/bin/python make_icon.py
pwd > "$HOME/.guitarra-ritmica-secuencia-dir"
chmod +x *.command
xattr -dr com.apple.quarantine . 2>/dev/null
echo "✅ Instalación terminada."
/bin/bash "./Guitarra Rítmica Secuencia.app/Contents/Resources/launcher.sh"
