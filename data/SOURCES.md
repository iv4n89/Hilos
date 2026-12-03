# Fuentes del catálogo de colores

`build-catalog.mjs` normaliza estos ficheros en `web/src/core/catalog.json`.

| Fichero | Contenido | Origen | Licencia |
|---|---|---|---|
| `dmc-floss.json` | 489 colores DMC con hex | [makebead/craft-color-codes](https://github.com/makebead/craft-color-codes) | CC BY 4.0 — *Color data: craft-color-codes by MakeBead (https://makebead.com)* |
| `Anchor.embpal`, `Madeira.embpal` | Paletas Anchor (444) y Madeira (369) con hex | [embroidery-space/embroiderly](https://github.com/embroidery-space/embroiderly) | GPL-3.0 (repositorio) |
| `ariadna.csv` | Paleta Ariadna (375) | [JuliaSzulc/flossverter](https://github.com/JuliaSzulc/flossverter) | GPL-3.0 |
| `lucas-dmc.json` | Carta Luca-S → DMC (496 números; 332 aproximados) | Tabla de [corolina.ru](https://corolina.ru) vía [DimaopLinkin/beading-app](https://github.com/DimaopLinkin/beading-app) | Sin licencia declarada |
| `dmc-cosmo-colors.json`, `dmc-old-new-jp-coats-colors.json` | Cartas DMC↔Cosmo, DMC↔J&P Coats↔Anchor | [cheshire137/cross-stitch-color-conversion](https://github.com/cheshire137/cross-stitch-color-conversion) | Sin licencia declarada |

Los hex son aproximaciones en pantalla, no colorimetría del fabricante. Para uso
personal no hay problema; si algún día publicas la app, revisa las licencias
GPL / sin licencia o sustituye esas fuentes.

Para regenerar: `node data/build-catalog.mjs` y vuelve a compilar la app.
