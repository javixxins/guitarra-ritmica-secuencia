#!/bin/bash
# Arranca la app y la abre en el navegador (también puedes usar el icono).
cd "$(dirname "$0")" || exit 1
pwd > "$HOME/.guitarra-ritmica-secuencia-dir"
/bin/bash "./Guitarra Rítmica Secuencia.app/Contents/Resources/launcher.sh"
