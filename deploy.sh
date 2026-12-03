#!/usr/bin/env bash
# Lo ejecuta Nexus (nexus.yml → deployment.command) desde /srv/projects/hilos.
set -euo pipefail
cd "$(dirname "$0")"

if [[ ! -f .env ]]; then
  cp .env.example .env
fi

# Guarda las imágenes actuales para rollback.sh
for img in hilos-web; do
  if docker image inspect "${img}:latest" >/dev/null 2>&1; then
    docker image tag "${img}:latest" "${img}:previous"
  fi
done

echo "Construyendo imágenes…"
docker compose build --pull
docker compose up -d --remove-orphans --wait --wait-timeout 180
docker compose ps
docker image prune -f >/dev/null
echo "Hilos desplegado."
