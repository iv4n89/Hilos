#!/usr/bin/env bash
# Lo ejecuta Nexus (nexus.yml → deployment.command) desde /srv/projects/hilos.
set -euo pipefail
cd "$(dirname "$0")"

if [[ ! -f .env ]]; then
  umask 077
  rand() { openssl rand -base64 "$1" | tr -d '\n/+=' ; }
  APP_PASSWORD=$(rand 18)
  cat > .env <<ENV
POSTGRES_PASSWORD=$(rand 24)
APP_USERNAME=admin
APP_PASSWORD=${APP_PASSWORD}
JWT_SECRET=$(rand 48)
COOKIE_SECURE=true
WEB_BIND=172.17.0.1
WEB_PORT=18090
ENV
  echo "Creado .env (modo 600). Usuario: admin — la contraseña está en $(pwd)/.env (APP_PASSWORD)."
fi

# Guarda las imágenes actuales para rollback.sh
for img in hilos-api hilos-web; do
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
