#!/bin/sh
set -e
# Migraciones y catálogo son idempotentes: se aplican en cada arranque.
./node_modules/.bin/prisma migrate deploy
node dist/prisma/seed.js
exec node dist/src/main.js
