#!/usr/bin/env bash
# Vuelve a las imágenes del despliegue anterior (etiquetadas por deploy.sh).
# Las migraciones de base de datos no se revierten.
set -euo pipefail
cd "$(dirname "$0")"

for img in hilos-api hilos-web; do
  if ! docker image inspect "${img}:previous" >/dev/null 2>&1; then
    echo "No hay imagen ${img}:previous; nada que revertir." >&2
    exit 1
  fi
done
for img in hilos-api hilos-web; do
  docker image tag "${img}:previous" "${img}:latest"
done
docker compose up -d --no-build --wait --wait-timeout 120
docker compose ps
echo "Rollback completado."
