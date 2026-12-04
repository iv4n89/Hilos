# Hilos

App para gestionar tus hilos de punto de cruz. **Funciona sin servidor ni internet**: el catálogo de colores
y el conversor van dentro de la app, y tu inventario se guarda en el propio teléfono.

Todo se organiza por color **DMC**: si añades un hilo de otra marca, se convierte a DMC y se guarda la
referencia original (marca + número).

- **Mis hilos**: madejas por DMC, con +/− rápidos, orígenes de cada madeja, notas y filtros.
- **Carta DMC**: los 489 colores; suma o resta madejas con un toque y ve cuáles te faltan.
- **Añadir hilos de cualquier marca**: eliges la marca (se recuerda la última), escribes su número y se guarda como DMC
  con la referencia original. Con *Añadir y seguir* metes varios de golpe.
- **Conversor**: entre DMC, Anchor, Madeira, Ariadna, Cosmo, Luca-S y J&P Coats, o desde un color cualquiera.
- **Patrones**: guarda todos los patrones que quieras. Al **empezar un proyecto** sus madejas quedan apartadas (no cuentan
  como disponibles en los demás patrones y Mis hilos lo indica); al **terminarlo** confirmas lo gastado y se descuenta.
  La **lista de la compra** junta lo que falta de los patrones que elijas, con tus madejas libres.
  **Imprimir**: una leyenda con tus colores (símbolo, color del patrón → el que usarás, madejas y puntos) y
  **tarjetas de organizador** para recortar, con el símbolo recortado del propio PDF.
  Abres el PDF de un patrón, la app busca su tabla de colores, la pasa a DMC y te separa lo que ya tienes
  de lo que tienes que comprar (con lista para compartir). Si la leyenda trae los puntos (o las madejas) de cada color,
  calcula cuántas madejas te faltan según la tela, las hebras, el tipo de punto (cruz completa o medio punto) y un margen.
  Incluye telas de **petit point** (lino sobre 1 hilo y gasa de seda, de 25 ct en adelante, o cualquier otra cuenta). Si no los trae, **cuenta los símbolos de la
  cuadrícula** (patrones con símbolos de texto, como los «compatibles con Pattern Keeper»), sin contar dos veces las filas
  que se repiten entre páginas. También puedes escribir los puntos a mano. Además calcula la **tela**: cuánto mide el
  bordado y qué trozo comprar (con margen para enmarcar) según el tamaño del diseño, que lee del patrón o mide en la cuadrícula. Para los colores que no tienes te
  propone **sustitutos de tus hilos** (los más parecidos por ΔE, sin repetir un color que ya usa el patrón) y una
  **vista previa** del diseño, dibujado punto a punto, para compararlo con los colores originales, los que has elegido o las sugerencias. Necesita un PDF con texto; los escaneos no se
  pueden leer.
- **Otras marcas**: si la marca no está en el catálogo (Sullivans, Venus…), indicas su color y se asigna el DMC más parecido.
- **Copias**: exporta una copia (.json, con tus hilos y tus patrones) o un CSV con el menú Compartir de Android (Drive, Archivos, correo…) y restáurala cuando quieras.

## Cómo convierte

1. **Carta**: si existe una equivalencia publicada (1435 en el catálogo), va primero. Las que la propia carta da como
   aproximadas (muchas de Luca-S) aparecen como *Carta ≈*.
2. **Por color**: los más parecidos según CIEDE2000 (ΔE < 2 casi idéntico, < 5 muy parecido).

Al añadir un hilo eliges entre los candidatos; después puedes reasignarlo a otro DMC (queda como *manual*).

## Dónde están los datos

- **Android**: en el almacenamiento privado de la app (SharedPreferences). Se conservan hasta que desinstalas
  la app o borras sus datos. Si tienes activada la copia de seguridad de Android, también entran en ella.
- **Navegador**: en `localStorage` de ese navegador.
- En ambos casos, exporta una copia desde **Copias** de vez en cuando.

El APK no pide el permiso de Internet.

## Estructura

| | |
|---|---|
| `web/` | React 19 + Vite + TanStack Query + Tailwind 4. `src/core/` tiene el catálogo, la colorimetría y la lógica del inventario (TypeScript puro, con tests) |
| `web/android/` | Proyecto Android de [Capacitor 7](https://capacitorjs.com) (`com.iv4n89.hilos`) |
| `data/` | Fuentes de color y `build-catalog.mjs`, que genera `web/src/core/catalog.json` (ver [data/SOURCES.md](data/SOURCES.md)) |

## Desarrollo

```bash
cd web
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest: CIEDE2000, conversiones, inventario y copias
npm run build:android && npx cap open android   # requiere Android Studio
```

## APK

El workflow **Android APK** compila el APK en cada push a `main` que toque `web/` o `data/` (o a mano desde *Actions*).
Con los secrets de firma puestos, cada build de `main` se publica como Release, y el último APK está siempre en
**https://github.com/iv4n89/Hilos/releases/latest/download/hilos.apk**. Sin firma, solo queda en los artefactos.

**Firma**: sin secrets, el APK es *debug* y cada build lleva otra firma (para actualizar hay que desinstalar,
y desinstalar borra los datos: exporta antes una copia). Para firmar siempre igual, crea un keystore y añade los
secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` y `ANDROID_KEY_PASSWORD`:

```bash
keytool -genkeypair -keystore hilos.jks -alias hilos -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 hilos.jks | gh secret set ANDROID_KEYSTORE_BASE64
```

## Versión web (opcional)

La misma app se puede servir como página estática (nginx). Está preparada como proyecto Nexus: `nexus.yml`,
`deploy.sh` y `rollback.sh` en la raíz, y el contenedor con labels `nexus.project: hilos`.

```bash
cp .env.example .env    # en local: WEB_BIND=127.0.0.1
docker compose up -d --build   # http://localhost:18090
```

En el VPS escucha en `172.17.0.1:18090` (bridge `docker0`) para que Caddy llegue por `host.docker.internal` sin exponer
el puerto. Para publicarla, añade [`caddy/hilos.caddy`](caddy/hilos.caddy) a `deploy/caddy-optional/` del Caddy de Ava.
Cada navegador guarda su propio inventario.
