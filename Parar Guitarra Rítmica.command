#!/bin/bash
# Detiene el servidor de la app.
cd "$(dirname "$0")" || exit 1
if [ -f .pid ] && kill "$(cat .pid)" 2>/dev/null; then echo "Parada."; else echo "No estaba en marcha."; fi
rm -f .pid .port
