import type { LegendSymbol, TextPiece } from './pattern';

/**
 * Cuenta los puntos de cada color en la cuadrícula de un patrón en PDF con texto
 * (los «compatibles con Pattern Keeper»): cada celda es un carácter de la fuente de
 * símbolos de la leyenda.
 *
 * Las páginas de un patrón grande suelen repetir una fila o columna de la página
 * vecina. Para no contarlas dos veces, cada símbolo se coloca en su celda absoluta
 * usando los números de la cuadrícula (10, 20, 30…) de los bordes de cada página.
 */
export interface ChartCount {
  /** puntos por «marca|código» */
  byThread: Map<string, number>;
  total: number;
  /** páginas con cuadrícula */
  pages: number;
  /** páginas en las que no se pudo situar la cuadrícula (contadas sin quitar repetidos) */
  pagesWithoutGrid: number;
  /** celdas en las que dos páginas no coinciden (indica un conteo dudoso) */
  conflicts: number;
  /** caracteres de la fuente de símbolos que no están en la leyenda */
  unknown: number;
  /** ancho × alto de la cuadrícula en puntos (de la primera a la última celda bordada) */
  size: { w: number; h: number } | null;
  /** la cuadrícula entera, para dibujarla: data[fila * w + columna] = índice en threads + 1 (0 = vacía) */
  grid: ChartGrid | null;
}

export interface ChartGrid {
  w: number;
  h: number;
  /** «marca|código» de cada índice */
  threads: string[];
  data: Uint16Array;
}

interface Cell {
  ch: string;
  x: number;
  y: number;
  font: string;
}

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
};

/** Media circular de la parte decimal: dónde caen los símbolos dentro de la celda. */
const phase = (vals: number[]) => {
  let sin = 0;
  let cos = 0;
  for (const v of vals) {
    const a = 2 * Math.PI * (v - Math.floor(v));
    sin += Math.sin(a);
    cos += Math.cos(a);
  }
  return Math.atan2(sin, cos) / (2 * Math.PI);
};

/** Escala (puntos de PDF por celda) y desplazamiento a partir de los números del borde. */
function fit(labels: { value: number; pos: number }[]) {
  if (labels.length < 2) return null;
  const pts = [...labels].sort((a, b) => a.value - b.value);
  const scales = pts
    .slice(1)
    .map((q, i) => (q.pos - pts[i].pos) / (q.value - pts[i].value))
    .filter((v) => Number.isFinite(v) && v > 0);
  if (!scales.length) return null;
  const scale = median(scales);
  // todos los números deben encajar en la misma rejilla
  if (pts.some((p) => Math.abs((p.pos - pts[0].pos) / scale - (p.value - pts[0].value)) > 0.5)) return null;
  return { scale, offset: median(pts.map((p) => p.value - p.pos / scale)) };
}

export function countChart(pages: TextPiece[][], legend: LegendSymbol[]): ChartCount | null {
  // Fuentes de símbolos: las de la leyenda que no son la del texto normal
  const fonts = new Set(legend.filter((s) => s.font && s.font !== s.codeFont).map((s) => s.font!));
  if (!fonts.size) return null;
  const textFonts = new Set(legend.map((s) => s.codeFont).filter((f): f is string => !!f && !fonts.has(f)));
  // Un símbolo es fuente + carácter: el mismo «1» en dos fuentes pueden ser dos colores.
  // Si un carácter solo aparece una vez en la leyenda, vale en cualquier fuente.
  const byFontChar = new Map<string, string>();
  const byChar = new Map<string, string | null>();
  for (const s of legend) {
    if (!s.font || !fonts.has(s.font)) continue;
    const thread = `${s.brand}|${s.code}`;
    if (!byFontChar.has(`${s.font}|${s.symbol}`)) byFontChar.set(`${s.font}|${s.symbol}`, thread);
    const prev = byChar.get(s.symbol);
    byChar.set(s.symbol, prev === undefined || prev === thread ? thread : null);
  }
  const threadOf = (c: { ch: string; font: string }) => byFontChar.get(`${c.font}|${c.ch}`) ?? byChar.get(c.ch) ?? undefined;
  const legendPieces = new Set(legend.map((s) => s.piece));

  // Caracteres de cada página en fuentes que no son de texto
  const pageCells: Cell[][] = pages.map((pieces) => {
    const cells: Cell[] = [];
    for (const p of pieces) {
      if (!p.font || textFonts.has(p.font) || legendPieces.has(p)) continue;
      if (!fonts.has(p.font) && /^\d{2,}$/.test(p.str.trim())) continue; // números del borde
      const chars = [...p.str];
      const w = p.width / (chars.length || 1);
      chars.forEach((ch, i) => {
        if (!/\s/.test(ch)) cells.push({ ch, x: p.x + w * (i + 0.5), y: p.y + p.height / 2, font: p.font! });
      });
    }
    return cells;
  });
  // Páginas de cuadrícula: con símbolos en la fuente de la leyenda.
  // Otras fuentes cuentan si en esas páginas casi todo lo que escriben son símbolos de la leyenda.
  const isChart = pageCells.map((cells) => cells.filter((c) => fonts.has(c.font)).length >= 4);
  const tally = new Map<string, { all: number; known: number }>();
  pageCells.forEach((cells, i) => {
    if (!isChart[i]) return;
    for (const c of cells) {
      if (fonts.has(c.font)) continue;
      const t = tally.get(c.font) ?? { all: 0, known: 0 };
      t.all++;
      if (threadOf(c)) t.known++;
      tally.set(c.font, t);
    }
  });
  for (const [font, t] of tally) if (t.known / t.all >= 0.9) fonts.add(font);

  const result: ChartCount = { byThread: new Map(), total: 0, pages: 0, pagesWithoutGrid: 0, conflicts: 0, unknown: 0, size: null, grid: null };
  const add = (c: { ch: string; font: string }, n = 1) => {
    const t = threadOf(c);
    if (!t) {
      result.unknown += n;
      return;
    }
    result.byThread.set(t, (result.byThread.get(t) ?? 0) + n);
    result.total += n;
  };

  const placed: { cells: Cell[]; col: { scale: number; offset: number }; row: { scale: number; offset: number } }[] = [];
  for (const [i, pieces] of pages.entries()) {
    // menos de 4 símbolos: será un ejemplo o un resto de la leyenda, no una cuadrícula
    if (!isChart[i]) continue;
    const cells = pageCells[i].filter((c) => fonts.has(c.font));
    result.pages++;

    const minX = Math.min(...cells.map((c) => c.x));
    const maxX = Math.max(...cells.map((c) => c.x));
    const minY = Math.min(...cells.map((c) => c.y));
    const maxY = Math.max(...cells.map((c) => c.y));
    const nums = pieces
      .filter((p) => !(p.font && fonts.has(p.font)) && /^\d{1,4}$/.test(p.str.trim()))
      .map((p) => ({ value: Number(p.str), cx: p.x + p.width / 2, cy: p.y + p.height / 2 }))
      .filter((n) => n.value > 0 && n.value % 5 === 0);
    const inX = (n: { cx: number }) => n.cx > minX - 30 && n.cx < maxX + 30;
    const inY = (n: { cy: number }) => n.cy > minY - 30 && n.cy < maxY + 30;
    // números de columna encima (o debajo) de la cuadrícula; de fila a la izquierda (o derecha)
    const topNums = nums.filter((n) => n.cy < minY && inX(n));
    const bottomNums = nums.filter((n) => n.cy > maxY && inX(n));
    const leftNums = nums.filter((n) => n.cx < minX && inY(n));
    const rightNums = nums.filter((n) => n.cx > maxX && inY(n));
    const col = fit((topNums.length >= 2 ? topNums : bottomNums).map((n) => ({ value: n.value, pos: n.cx })));
    const row = fit((leftNums.length >= 2 ? leftNums : rightNums).map((n) => ({ value: n.value, pos: n.cy })));

    if (col && row) placed.push({ cells, col, row });
    else {
      result.pagesWithoutGrid++;
      for (const c of cells) add(c);
    }
  }

  if (placed.length) {
    // misma fase para todas las páginas (salen del mismo programa): evita desfases de una celda
    const all = placed.flatMap((p) => p.cells.map((c) => ({ vx: p.col.offset + c.x / p.col.scale, vy: p.row.offset + c.y / p.row.scale })));
    const px = phase(all.map((a) => a.vx));
    const py = phase(all.map((a) => a.vy));
    const grid = new Map<string, Cell>();
    for (const p of placed) {
      for (const c of p.cells) {
        const key = `${Math.round(p.col.offset + c.x / p.col.scale - px)},${Math.round(p.row.offset + c.y / p.row.scale - py)}`;
        const prev = grid.get(key);
        if (prev === undefined) grid.set(key, c);
        else if (prev.ch !== c.ch || prev.font !== c.font) result.conflicts++;
      }
    }
    for (const c of grid.values()) add(c);
    if (!result.pagesWithoutGrid) {
      let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const k of grid.keys()) {
        const [x, y] = k.split(',').map(Number);
        [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
      }
      const w = x1 - x0 + 1;
      const h = y1 - y0 + 1;
      result.size = { w, h };
      if (w * h <= 4_000_000) {
        const threads: string[] = [];
        const index = new Map<string, number>();
        const data = new Uint16Array(w * h);
        for (const [k, c] of grid) {
          const t = threadOf(c);
          if (!t) continue;
          let i = index.get(t);
          if (i === undefined) {
            i = threads.push(t);
            index.set(t, i);
          }
          const [x, y] = k.split(',').map(Number);
          data[(y - y0) * w + (x - x0)] = i;
        }
        result.grid = { w, h, threads, data };
      }
    }
  }
  return result.total > 0 ? result : null;
}
