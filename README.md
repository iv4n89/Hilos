# Hilos

App para gestionar tus hilos de punto de cruz. Todo se organiza por color **DMC**:
si añades un hilo de otra marca, se convierte a DMC y se guarda la referencia
original (marca + número).

- **Mis hilos**: madejas por DMC, con +/− rápidos, orígenes de cada madeja, notas, filtros y exportación a CSV.
- **Carta DMC**: los 489 colores; suma o resta madejas con un toque y ve cuáles te faltan.
- **Conversor**: entre DMC, Anchor, Madeira, Ariadna, Cosmo y J&P Coats, o desde un color cualquiera (hex).
- **Otras marcas**: si la marca no está en el catálogo (Sullivans, Venus…), indicas su color y se asigna el DMC más parecido.

## Cómo convierte

1. **Carta**: si existe una equivalencia publicada (939 en el catálogo), va primero.
2. **Por color**: los más parecidos según CIEDE2000 (ΔE < 2 casi idéntico, < 5 muy parecido).

Al añadir un hilo eliges entre los candidatos; después puedes reasignarlo a otro DMC (queda como *manual*).

## Stack

| | |
|---|---|
| `api/` | NestJS 11 + Prisma 6 + PostgreSQL 16. Catálogo en memoria para búsquedas y conversiones |
| `web/` | React 19 + Vite 6 + TanStack Query + Tailwind 4, servido por nginx (que también hace de proxy a `/api`) |
| `data/` | Fuentes de color y script que genera `api/prisma/data/catalog.json` (ver [data/SOURCES.md](data/SOURCES.md)) |

Autenticación: un único usuario (`APP_USERNAME` / `APP_PASSWORD`), sesión JWT en cookie httpOnly de 30 días, login limitado a 5 intentos/min.

## Desarrollo local

```bash
# Postgres
docker run -d --name hilos-pg -e POSTGRES_USER=hilos -e POSTGRES_PASSWORD=hilos -e POSTGRES_DB=hilos -p 5432:5432 postgres:16-alpine

# API (http://localhost:3000)
cd api
cat > .env <<'ENV'
DATABASE_URL=postgresql://hilos:hilos@localhost:5432/hilos
APP_USERNAME=admin
APP_PASSWORD=changeme
JWT_SECRET=dev-secret-dev-secret-dev-secret-0123456789
COOKIE_SECURE=false
ENV
npm install
npx prisma migrate dev   # crea tablas y ejecuta el seed
npm run start:dev

# Web (http://localhost:5173, con proxy /api → :3000)
cd web && npm install && npm run dev
```

Tests: `cd api && npm test` (CIEDE2000 con los datos de Sharma + conversiones sobre el catálogo real).

Stack completo en Docker: `cp .env.example .env` (con `WEB_BIND=127.0.0.1` y `COOKIE_SECURE=false`) y `docker compose up -d --build` → http://localhost:18090

## App Android

`web/` se empaqueta con [Capacitor](https://capacitorjs.com) (`web/android/`): es la misma app React dentro de un WebView,
conectada a tu API del VPS. En el login aparece un campo **Servidor** (por defecto `https://hilos-dmc.duckdns.org`;
se cambia con la variable de repositorio `HILOS_SERVER`). Debe ser `https`.

- La API acepta el token como `Authorization: Bearer` además de la cookie, y permite CORS solo a los orígenes de
  Capacitor (`CORS_ORIGINS`, por defecto `https://localhost,capacitor://localhost,http://localhost`).
- El APK lo genera el workflow **Android APK** en cada push a `main` que toque `web/` (o a mano desde *Actions*):
  descárgalo de los artefactos de la ejecución. Con un tag `v1.2.0` además se publica como Release.
- **Firma**: sin secrets, el APK es *debug* y cada build lleva otra firma (para actualizar hay que desinstalar).
  Para firmar siempre igual, crea un keystore y añade los secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
  `ANDROID_KEY_ALIAS` y `ANDROID_KEY_PASSWORD`:
  ```bash
  keytool -genkeypair -keystore hilos.jks -alias hilos -keyalg RSA -keysize 4096 -validity 10000
  base64 -w0 hilos.jks | gh secret set ANDROID_KEYSTORE_BASE64
  ```
- En local: `cd web && npm run build:android && npx cap open android` (requiere Android Studio).
- Exportar CSV solo está en la versión web.

## Despliegue en el VPS con Nexus

El repo ya está preparado como proyecto Nexus: `nexus.yml`, `deploy.sh` y `rollback.sh` en la raíz,
y todos los contenedores con labels `nexus.project: hilos` / `nexus.service`.

1. **Clonar en el VPS** en `/srv/projects/hilos` (con la importación de GitHub de Nexus o a mano):
   ```bash
   git clone https://github.com/<tu-usuario>/hilos.git /srv/projects/hilos
   ```
2. **Desplegar** desde Nexus (*Deploy*) o con `./deploy.sh`. La primera vez crea `.env` (modo 600)
   con contraseñas aleatorias; el usuario es `admin` y la contraseña está en `APP_PASSWORD`.
   Puedes cambiar los valores desde la pestaña Env de Nexus y volver a desplegar.
3. **DNS + TLS**: crea el subdominio DuckDNS `hilos-dmc` apuntando al VPS y añade
   [`caddy/hilos.caddy`](caddy/hilos.caddy) al Caddy de Ava (instrucciones dentro del fichero).
4. Nexus vigila la salud en `http://172.17.0.1:18090/api/health`.

Notas:
- La web solo escucha en `172.17.0.1:18090` (bridge `docker0`), así Caddy llega por `host.docker.internal`
  pero el puerto no queda expuesto a internet (los puertos publicados por Docker se saltan UFW).
- La base de datos no publica puertos; el explorador de BD de Nexus la alcanza por la IP del contenedor.
- `deploy.sh` etiqueta las imágenes actuales como `:previous` antes de construir; `rollback.sh` vuelve a ellas (no revierte migraciones).
- Las migraciones (`prisma migrate deploy`) y el seed del catálogo se ejecutan al arrancar la API y son idempotentes.
- Copia de seguridad manual: `docker compose exec db pg_dump -U hilos hilos > hilos.sql`.
