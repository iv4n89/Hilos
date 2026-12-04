import type { CatalogIndex, Match, PublicColor } from './catalog-index';
import { strip } from './catalog-index';

/** Un trozo de texto del PDF con su posición (x a la izquierda, y hacia abajo). */
export interface TextPiece {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** fuente del PDF: los símbolos de la cuadrícula suelen ir en una fuente propia */
  font?: string;
}

export interface PatternThread {
  /** marca y código tal como aparecen en el patrón */
  brand: string;
  code: string;
  page: number;
  /** línea de la que sale, para que se pueda revisar */
  line: string;
  how: 'column' | 'inline' | 'name';
  /** puntos de este color según la leyenda, si los trae */
  stitches?: number;
  /** madejas según la leyenda, si las trae */
  skeins?: number;
  /** símbolo del color en la cuadrícula */
  symbol?: string;
  /** los puntos salen de contar la cuadrícula, no de la leyenda */
  counted?: boolean;
}

/** Símbolo de la leyenda con su trozo de texto (para no contarlo como punto). */
export interface LegendSymbol {
  symbol: string;
  font?: string;
  /** fuente del código del hilo en esa fila: si coincide, el «símbolo» es texto normal */
  codeFont?: string;
  brand: string;
  code: string;
  piece: TextPiece;
  /** página (1 = la primera leída) y caja del símbolo, para recortar su imagen */
  page: number;
  box: { x: number; y: number; w: number; h: number };
}

export interface PatternColor {
  dmc: PublicColor;
  /** hilos del patrón que llevan a este DMC */
  sources: PatternThread[];
  /** conversión usada si el patrón no venía en DMC */
  conversion: Match | null;
  /** suma de puntos de la leyenda (null si no los trae) */
  stitches: number | null;
  /** madejas que indica la leyenda (null si no las trae) */
  skeins: number | null;
  /** los puntos se han contado en la cuadrícula */
  counted?: boolean;
}

/** Tela y hebras que menciona el patrón, para proponerlas en el cálculo de madejas. */
export interface PatternHints {
  fabricCount: number | null;
  strands: number | null;
  /** tamaño del diseño en puntos (ancho × alto), si el patrón lo dice */
  size: { w: number; h: number } | null;
}

interface Token {
  text: string;
  x: number;
  xEnd: number;
  font?: string;
  piece: TextPiece;
}

interface Line {
  page: number;
  y: number;
  text: string;
  tokens: Token[];
}

/** Palabras que nombran una marca en la cabecera de la leyenda. */
const BRAND_WORDS: Record<string, string> = {
  dmc: 'dmc',
  anchor: 'anchor',
  anc: 'anchor',
  madeira: 'madeira',
  mad: 'madeira',
  lucas: 'lucas',
  'luca-s': 'lucas',
  luca: 'lucas',
  cosmo: 'cosmo',
  ariadna: 'ariadna',
  'j&p': 'jpcoats',
  'j&pcoats': 'jpcoats',
  coats: 'jpcoats',
};

/** Cabeceras genéricas de la columna del número de hilo. */
/** Cabeceras de la columna de número de puntos y de madejas. */
const STITCH_WORDS = new Set(['stitches', 'stitch', 'sts', 'puntos', 'puntadas', 'count', 'cruces', 'crosses', 'x-stitches']);
const SKEIN_WORDS = new Set(['skeins', 'skein', 'madejas', 'madeja', 'sk']);
const NUMBER_WORDS = new Set(['number', 'no', 'nº', 'n°', 'num', 'code', 'código', 'codigo', 'ref']);
/** Solo valen como columna del número si la cabecera no tiene otra más clara (a veces son la del nombre). */
const WEAK_NUMBER_WORDS = new Set(['floss', 'color', 'colour', 'colours', 'colors', 'hilo', 'hilos', 'mouliné', 'mouline', 'thread', 'threads']);
/** Otras palabras típicas de una leyenda, para confirmar que una línea es su cabecera. */
const LEGEND_WORDS = new Set(['symbol', 'symbols', 'símbolo', 'simbolo', 'name', 'nombre', 'description', 'descripción', 'descripcion', 'stitches', 'puntadas', 'puntos', 'strands', 'hebras', 'skeins', 'madejas', 'key', 'leyenda', 'legend', 'sym', 'type', 'tipo']);

const WITH_COUNT = /(?:^|\s)([A-Za-z]?\d{1,5}[A-Za-z]?|Blanc|Ecru|B5200|White)\s+\((\d[\d.,]*)\s*(?:ct|sts|stitches|pts|puntos)\)/gi;
const INLINE = /\b(DMC|Anchor|Madeira|Luca-?S|Cosmo|Ariadna)\s*(?:n[º°o]\.?|#)?\s*([A-Za-z]?\d{1,5}[A-Za-z]?|Blanc|Ecru|B5200|White)\b/gi;

const clean = (s: string) => s.toLowerCase().replace(/[.:,;()[\]]/g, '').trim();
const normName = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Agrupa los trozos de texto en líneas (por página, misma altura) y las parte en palabras con su x. */
export function toLines(pages: TextPiece[][]): Line[] {
  const lines: Line[] = [];
  pages.forEach((pieces, idx) => {
    const sorted = pieces.filter((p) => p.str.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
    const groups: TextPiece[][] = [];
    for (const p of sorted) {
      const g = groups[groups.length - 1];
      const tol = Math.max(2, Math.min(p.height || 8, 12) * 0.45);
      if (g && Math.abs(g[0].y - p.y) <= tol) g.push(p);
      else groups.push([p]);
    }
    for (const g of groups) {
      g.sort((a, b) => a.x - b.x);
      const tokens: Token[] = [];
      for (const p of g) {
        // reparte el ancho del trozo entre sus palabras, en proporción a su longitud
        const total = p.str.length || 1;
        const re = /\S+/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(p.str))) {
          const x = p.x + (p.width * m.index) / total;
          tokens.push({ text: m[0], x, xEnd: x + (p.width * m[0].length) / total, font: p.font, piece: p });
        }
      }
      lines.push({ page: idx + 1, y: g[0].y, tokens, text: tokens.map((t) => t.text).join(' ') });
    }
  });
  return lines;
}

/** Busca la leyenda de colores de un patrón y devuelve los colores DMC que necesita. */
export function findPatternColors(
  pages: TextPiece[][],
  cat: CatalogIndex,
): { colors: PatternColor[]; threads: PatternThread[]; docBrand: string; hints: PatternHints; symbols: LegendSymbol[] } {
  const lines = toLines(pages);
  const docBrand = guessDocBrand(lines);
  const threads: PatternThread[] = [];
  const symbols: LegendSymbol[] = [];
  const seen = new Set<string>();
  const push = (t: PatternThread, line?: Line, codeTok?: Token | null) => {
    const k = `${t.brand}|${t.code}`;
    // símbolo: la palabra de un solo carácter justo antes del código (o de «DMC 310»)
    const sym = line && codeTok ? symbolBefore(line, codeTok) : null;
    if (sym)
      symbols.push({
        symbol: sym.text,
        font: sym.font,
        codeFont: codeTok!.font,
        brand: t.brand,
        code: t.code,
        piece: sym.piece,
        page: line!.page,
        box: { x: sym.x, y: sym.piece.y, w: sym.xEnd - sym.x, h: sym.piece.height },
      });
    if (seen.has(k)) {
      // el mismo hilo en otra tabla (p. ej. medios puntos o la de longitudes): se suman sus puntos
      const prev = threads.find((x) => `${x.brand}|${x.code}` === k)!;
      if (t.stitches != null) prev.stitches = (prev.stitches ?? 0) + t.stitches;
      if (t.skeins != null) prev.skeins = Math.max(prev.skeins ?? 0, t.skeins);
      if (!prev.symbol && sym) prev.symbol = sym.text;
      return;
    }
    seen.add(k);
    threads.push(sym ? { ...t, symbol: sym.text } : t);
  };

  const lookup = (brand: string, raw: string) => {
    const code = raw.replace(/[*.,;:)]+$/, '').replace(/^[#(]+/, '');
    if (!code) return null;
    return cat.find(brand, code) ?? (brand === 'lucas' && /^s\d+$/i.test(code) ? cat.find(brand, code.slice(1)) : null);
  };

  let columns: Column[] = [];
  let stitchCols: Column[] = [];
  let skeinCols: Column[] = [];
  let misses = 0;
  let page = 0;
  for (const line of lines) {
    if (line.page !== page) {
      page = line.page;
      misses = Math.min(misses, 3); // una tabla puede seguir en la página siguiente
    }

    // 1. ¿Cabecera de la leyenda?
    const header = headerColumns(line, docBrand);
    if (header.cols.length) {
      columns = header.cols;
      stitchCols = header.stitchCols;
      skeinCols = header.skeinCols;
      misses = 0;
      continue;
    }

    // Las filas de la cuadrícula (casi todo símbolos sueltos) no son leyenda
    if (isChartRow(line)) {
      columns = []; // y si había una tabla abierta, ya ha terminado
      continue;
    }

    let hit = false;
    // 2. Fila bajo una cabecera: el código que cae en la columna de la marca
    if (columns.length) {
      // Si la fila trae varias marcas del mismo hilo (Luca-S | DMC | Anchor), basta con una:
      // la columna DMC si tiene dato; si no, la primera marca que lo tenga.
      const hits = columns.flatMap((col) => {
        const tok = nearestToken(line.tokens, col);
        const c = tok && lookup(col.brand, tok.text);
        return c ? [{ c, col, tok }] : [];
      });
      const brand = hits.some((h) => h.c.brand === 'dmc') ? 'dmc' : hits[0]?.c.brand;
      for (const { c, col, tok } of hits.filter((h) => h.c.brand === brand)) {
        const stitches = readNumber(line.tokens, ownColumn(col, stitchCols, columns), true);
        const skeins = readNumber(line.tokens, ownColumn(col, skeinCols, columns), false);
        push({
          brand: c.brand,
          code: c.code,
          page: line.page,
          line: line.text,
          how: 'column',
          ...(stitches != null ? { stitches } : {}),
          ...(skeins != null ? { skeins } : {}),
        }, line, tok);
        hit = true;
      }
      if (!hit && ++misses >= 6) columns = [];
      else if (hit) misses = 0;
    }

    // 3. «DMC 310», «Anchor 403»… dentro del texto
    const at = tokenAt(line);
    for (const m of line.text.matchAll(INLINE)) {
      const brand = BRAND_WORDS[clean(m[1]).replace('luca-s', 'lucas')] ?? 'dmc';
      const c = lookup(brand, m[2]);
      if (c) {
        push({ brand: c.brand, code: c.code, page: line.page, line: line.text, how: 'inline' }, line, at(m.index));
        hit = true;
      }
    }

    // 3b. «310 (12502 ct)»: código seguido de sus puntos entre paréntesis
    if (!hit) {
      for (const m of line.text.matchAll(WITH_COUNT)) {
        const c = lookup(docBrand, m[1]);
        const stitches = Number(m[2].replace(/[.,]/g, ''));
        if (c && stitches > 0) {
          push({ brand: c.brand, code: c.code, page: line.page, line: line.text, how: 'inline', stitches }, line, at(m.index + m[0].indexOf(m[1])));
          hit = true;
        }
      }
    }

    // 4. Sin cabecera reconocible: «310 Black», «3713 Salmon Very Light» (código + su nombre DMC)
    if (!hit) {
      const t = byName(line, cat, docBrand);
      if (t) push(t);
    }
  }

  return { colors: toDmcColors(threads, cat), threads, docBrand, hints: guessHints(lines), symbols };
}

function isChartRow(line: Line) {
  if (line.tokens.length > 40) return true;
  const singles = line.tokens.filter((t) => [...t.text].length === 1).length;
  return singles >= 8 && singles >= line.tokens.length * 0.7;
}

/** Busca el token que empieza en una posición del texto de la línea. */
function tokenAt(line: Line) {
  const starts: number[] = [];
  let pos = 0;
  for (const t of line.tokens) {
    starts.push(pos);
    pos += t.text.length + 1;
  }
  return (index: number | undefined) => {
    const i = starts.indexOf(index ?? -1);
    return i >= 0 ? line.tokens[i] : null;
  };
}

/** El símbolo de una fila de la leyenda: palabra de un solo carácter justo antes del código. */
function symbolBefore(line: Line, codeTok: Token): Token | null {
  const i = line.tokens.indexOf(codeTok);
  const prev = i > 0 ? line.tokens[i - 1] : null;
  if (!prev || [...prev.text].length !== 1) return null;
  return prev;
}

type Column = { brand: string; x: number; xEnd: number };

/**
 * Columna de puntos/madejas que corresponde a una columna de marca: la primera a su derecha
 * que no tenga otra columna de marca en medio (así sirven dos tablas lado a lado).
 */
function ownColumn(col: Column, candidates: Column[], brandCols: Column[]): Column | null {
  const right = candidates.filter((c) => c.x > col.x).sort((a, b) => a.x - b.x)[0];
  if (!right) return null;
  const between = brandCols.some((b) => b !== col && b.x > col.x && b.x < right.x && b.brand === col.brand);
  return between ? null : right;
}

/** Número de la fila que cae bajo una columna («1,234», «1.234», «0.5»…). */
function readNumber(tokens: Token[], col: Column | null, integer: boolean): number | null {
  if (!col) return null;
  const tok = nearestToken(tokens, col);
  if (!tok) return null;
  let t = tok.text.replace(/[()]/g, '');
  if (integer) {
    if (/^\d{1,3}([.,\s]\d{3})+$/.test(t)) t = t.replace(/[.,\s]/g, '');
    if (!/^\d{1,6}$/.test(t)) return null;
    return Number(t);
  }
  t = t.replace(',', '.');
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n > 0 && n < 100 ? n : null;
}

/** «Aida 14», «14 count», «16ct», «2 strands», «2 hebras»… */
function guessHints(lines: Line[]): PatternHints {
  // Solo se propone la tela si el patrón menciona una sola (muchos listan tamaños para varias)
  const fabrics = new Set<number>();
  let strands: number | null = null;
  // «286 x 500 Stitches», «450x450 Stitches», «Stitch Count: 299w x 474h»: el que más se repita
  const sizes = new Map<string, number>();
  // «over 1», «sobre 1 hilo», «petit point»: la tela se borda hilo a hilo y su cuenta es la de los puntos
  const overOne = lines.some((l) => /\b(?:over|sobre)\s+(?:1|one|un)\b(?!\s*(?:x|×|\d))|petit[- ]point/i.test(l.text));
  for (const l of lines) {
    const t = l.text;
    if (/stitch|puntos|puntadas|design|size|tamaño|dimensions?/i.test(t)) {
      for (const m of t.matchAll(/(?<![\d.,])(\d{2,4})\s*w?\s*[x×]\s*(\d{2,4})\s*h?(?![\d.,])/gi)) {
        const k = `${m[1]}x${m[2]}`;
        sizes.set(k, (sizes.get(k) ?? 0) + 1);
      }
    }
    for (const m of t.matchAll(/\b(1[1-8]|2[0-5]|28|30|32|36|40|46|48|56|72)\s*-?\s*(?:ct|count|cuentas)\b|\baida\s*(1[1-8]|20)\b/gi)) {
      const n = Number(m[1] ?? m[2]);
      fabrics.add(n >= 28 && !overOne ? n / 2 : n); // lino 28 sobre 2 hilos = 14; sobre 1 = 28
    }
    if (strands == null) {
      const m = t.match(/\b([1-4])\s*(?:strands?|hebras?|hilos? de mouliné)\b/i);
      if (m) strands = Number(m[1]);
    }
  }
  const best = [...sizes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const [w, h] = best ? best.split('x').map(Number) : [0, 0];
  return { fabricCount: fabrics.size === 1 ? [...fabrics][0] : null, strands, size: best ? { w, h } : null };
}

function guessDocBrand(lines: Line[]): string {
  const count = new Map<string, number>();
  for (const l of lines) {
    for (const t of l.tokens) {
      const b = BRAND_WORDS[clean(t.text)];
      if (b && clean(t.text).length > 3) count.set(b, (count.get(b) ?? 0) + 1);
    }
  }
  const best = [...count.entries()].sort((a, b) => b[1] - a[1])[0];
  return best?.[0] ?? 'dmc';
}

function headerColumns(line: Line, docBrand: string): { cols: Column[]; stitchCols: Column[]; skeinCols: Column[] } {
  const none = { cols: [], stitchCols: [], skeinCols: [] };
  const words = line.tokens.map((t) => clean(t.text));
  if (words.length < 2 || words.length > 16) return none;
  // muchos números, o alguno largo: una fila de datos, no una cabecera
  // («Stitches 14 ct aida 18 ct aida» sí puede serlo)
  const numbers = line.tokens.filter((t) => /^\d+([.,]\d+)?$/.test(t.text));
  if (numbers.some((t) => /^\d{3,}/.test(t.text)) || numbers.length * 3 > line.tokens.length) return none;
  const stitchCols = line.tokens.filter((_, i) => STITCH_WORDS.has(words[i])).map((t) => ({ brand: '', x: t.x, xEnd: t.xEnd }));
  const skeinCols = line.tokens.filter((_, i) => SKEIN_WORDS.has(words[i])).map((t) => ({ brand: '', x: t.x, xEnd: t.xEnd }));
  const legend = words.some((w) => LEGEND_WORDS.has(w));
  const cols: { brand: string; x: number; xEnd: number }[] = [];
  line.tokens.forEach((t, i) => {
    const w = words[i];
    // «J&P Coats» en dos palabras
    const joined = i + 1 < words.length ? w + words[i + 1] : '';
    const brand = BRAND_WORDS[w] ?? (BRAND_WORDS[joined] && w === 'j&p' ? BRAND_WORDS[joined] : undefined);
    if (brand && !(w === 'coats' && words[i - 1] === 'j&p')) cols.push({ brand, x: t.x, xEnd: t.xEnd });
    else if (legend && NUMBER_WORDS.has(w)) cols.push({ brand: docBrand, x: t.x, xEnd: t.xEnd });
  });
  if (!cols.length && legend) {
    line.tokens.forEach((t, i) => WEAK_NUMBER_WORDS.has(words[i]) && cols.push({ brand: docBrand, x: t.x, xEnd: t.xEnd }));
  }
  // una cabecera con marcas necesita otra palabra de leyenda o al menos dos columnas de marca
  if (!cols.length) return none;
  const brandCols = cols.filter((c) => c.brand);
  if (!legend && brandCols.length < 2) return none;
  return { cols, stitchCols, skeinCols };
}

function nearestToken(tokens: Token[], col: { x: number; xEnd: number }) {
  const center = (col.x + col.xEnd) / 2;
  const width = Math.max(col.xEnd - col.x, 10);
  let best: Token | null = null;
  let bestD = Infinity;
  for (const t of tokens) {
    const overlap = Math.min(t.xEnd, col.xEnd + width * 0.6) - Math.max(t.x, col.x - width * 0.6);
    const d = Math.abs((t.x + t.xEnd) / 2 - center);
    if ((overlap > 0 || d < width * 1.2 + 6) && d < bestD) {
      best = t;
      bestD = d;
    }
  }
  return best;
}

function byName(line: Line, cat: CatalogIndex, docBrand: string): PatternThread | null {
  const brand = cat.brand(docBrand)?.hasHex ? docBrand : 'dmc';
  const norm = normName(line.text);
  for (let i = 0; i < line.tokens.length; i++) {
    const tok = line.tokens[i].text.replace(/[*.,;:]+$/, '');
    if (!/^(\d{1,5}[a-z]?|blanc|ecru|b5200)$/i.test(tok)) continue;
    const c = cat.find(brand, tok);
    if (!c?.name) continue;
    const name = normName(c.name);
    // el nombre del color tiene que aparecer en la línea (al menos sus dos primeras palabras)
    const words = name.split(' ');
    const needle = words.slice(0, Math.min(2, words.length)).join(' ');
    if (needle.length >= 3 && norm.includes(needle)) {
      return { brand: c.brand, code: c.code, page: line.page, line: line.text, how: 'name' };
    }
  }
  return null;
}

/** Agrupa los hilos del patrón por su DMC (convirtiendo los de otras marcas). */
export function toDmcColors(threads: PatternThread[], cat: CatalogIndex): PatternColor[] {
  const out = new Map<string, PatternColor>();
  for (const t of threads) {
    const src = cat.find(t.brand, t.code);
    if (!src) continue;
    const best = cat.toDmc(src)[0];
    if (!best) continue;
    const dmc = cat.byIdOrNull(best.color.id)!;
    const entry: PatternColor = out.get(dmc.code) ?? {
      dmc: strip(dmc),
      sources: [],
      conversion: t.brand === 'dmc' ? null : best,
      stitches: null,
      skeins: null,
    };
    entry.sources.push(t);
    if (t.counted) entry.counted = true;
    if (t.stitches != null) entry.stitches = (entry.stitches ?? 0) + t.stitches;
    if (t.skeins != null) entry.skeins = (entry.skeins ?? 0) + t.skeins;
    out.set(dmc.code, entry);
  }
  return [...out.values()];
}
