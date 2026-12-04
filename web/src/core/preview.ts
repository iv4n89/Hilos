import type { ChartGrid } from './chart';

/** Cuadrícula de un patrón en colores DMC, guardable: celdas en tramos (RLE). */
export interface PatternGrid {
  w: number;
  h: number;
  /** código DMC de cada índice (el índice 0 es una celda vacía) */
  palette: string[];
  /** «índice» o «índice.repeticiones» en base 36, separados por comas */
  rle: string;
}

/** Pasa la cuadrícula del conteo a colores DMC (`toDmc`: «marca|código» → DMC). */
export function gridToDmc(grid: ChartGrid, toDmc: Map<string, string>): PatternGrid {
  const palette: string[] = [];
  const index = new Map<string, number>();
  // índice de la cuadrícula → índice de la paleta DMC (dos hilos pueden ser el mismo DMC)
  const remap = [0, ...grid.threads.map((t) => {
    const dmc = toDmc.get(t);
    if (!dmc) return 0;
    let i = index.get(dmc);
    if (i === undefined) {
      i = palette.push(dmc);
      index.set(dmc, i);
    }
    return i;
  })];
  const parts: string[] = [];
  const d = grid.data;
  for (let i = 0; i < d.length; ) {
    const v = remap[d[i]];
    let j = i + 1;
    while (j < d.length && remap[d[j]] === v) j++;
    const run = j - i;
    parts.push(run > 1 ? `${v.toString(36)}.${run.toString(36)}` : v.toString(36));
    i = j;
  }
  return { w: grid.w, h: grid.h, palette, rle: parts.join(',') };
}

/** Celdas de la cuadrícula: índice en la paleta + 1, o 0 si está vacía. */
export function decodeGrid(g: PatternGrid): Uint16Array {
  const out = new Uint16Array(g.w * g.h);
  let pos = 0;
  for (const part of g.rle.split(',')) {
    const [v, run] = part.split('.');
    const n = run ? parseInt(run, 36) : 1;
    out.fill(parseInt(v, 36), pos, pos + n);
    pos += n;
  }
  return out;
}

const rgb = (hex: string | null | undefined): [number, number, number] => {
  const m = hex?.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [200, 200, 200];
};

/**
 * Píxeles RGBA de la cuadrícula. `colorOf` da el color de cada DMC de la paleta (con los
 * cambios aplicados); con `highlight`, las celdas que no cambian se aclaran para ver dónde cae lo cambiado.
 */
export function renderGrid(
  g: PatternGrid,
  cells: Uint16Array,
  colorOf: (dmc: string) => { hex: string | null; changed: boolean },
  { background = '#fbf8f1', highlight = false }: { background?: string; highlight?: boolean } = {},
): Uint8ClampedArray {
  const bg = rgb(background);
  const pal = [
    { c: bg, changed: false },
    ...g.palette.map((code) => {
      const r = colorOf(code);
      return { c: rgb(r.hex), changed: r.changed };
    }),
  ];
  const fade = (v: number, b: number) => Math.round(b + (v - b) * 0.18);
  const colors = pal.map(({ c, changed }, i) => (highlight && i > 0 && !changed ? ([fade(c[0], bg[0]), fade(c[1], bg[1]), fade(c[2], bg[2])] as const) : c));
  const px = new Uint8ClampedArray(cells.length * 4);
  for (let i = 0; i < cells.length; i++) {
    const c = colors[cells[i]] ?? bg;
    px[i * 4] = c[0];
    px[i * 4 + 1] = c[1];
    px[i * 4 + 2] = c[2];
    px[i * 4 + 3] = 255;
  }
  return px;
}
