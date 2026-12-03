import type { CatalogIndex, Match, PublicColor } from './catalog-index';
import { strip } from './catalog-index';

/** Un trozo de texto del PDF con su posición (x a la izquierda, y hacia abajo). */
export interface TextPiece {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PatternThread {
  /** marca y código tal como aparecen en el patrón */
  brand: string;
  code: string;
  page: number;
  /** línea de la que sale, para que se pueda revisar */
  line: string;
  how: 'column' | 'inline' | 'name';
}

export interface PatternColor {
  dmc: PublicColor;
  /** hilos del patrón que llevan a este DMC */
  sources: PatternThread[];
  /** conversión usada si el patrón no venía en DMC */
  conversion: Match | null;
}

interface Token {
  text: string;
  x: number;
  xEnd: number;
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
const NUMBER_WORDS = new Set(['number', 'no', 'nº', 'n°', 'num', 'code', 'código', 'codigo', 'floss', 'color', 'colour', 'colours', 'colors', 'hilo', 'hilos', 'ref', 'mouliné', 'mouline', 'thread', 'threads']);
/** Otras palabras típicas de una leyenda, para confirmar que una línea es su cabecera. */
const LEGEND_WORDS = new Set(['symbol', 'symbols', 'símbolo', 'simbolo', 'name', 'nombre', 'description', 'descripción', 'descripcion', 'stitches', 'puntadas', 'puntos', 'strands', 'hebras', 'skeins', 'madejas', 'key', 'leyenda', 'legend', 'sym', 'type', 'tipo']);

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
          tokens.push({ text: m[0], x, xEnd: x + (p.width * m[0].length) / total });
        }
      }
      lines.push({ page: idx + 1, y: g[0].y, tokens, text: tokens.map((t) => t.text).join(' ') });
    }
  });
  return lines;
}

/** Busca la leyenda de colores de un patrón y devuelve los colores DMC que necesita. */
export function findPatternColors(pages: TextPiece[][], cat: CatalogIndex): { colors: PatternColor[]; threads: PatternThread[]; docBrand: string } {
  const lines = toLines(pages);
  const docBrand = guessDocBrand(lines);
  const threads: PatternThread[] = [];
  const seen = new Set<string>();
  const push = (t: PatternThread) => {
    const k = `${t.brand}|${t.code}`;
    if (seen.has(k)) return;
    seen.add(k);
    threads.push(t);
  };

  const lookup = (brand: string, raw: string) => {
    const code = raw.replace(/[*.,;:)]+$/, '').replace(/^[#(]+/, '');
    if (!code) return null;
    return cat.find(brand, code) ?? (brand === 'lucas' && /^s\d+$/i.test(code) ? cat.find(brand, code.slice(1)) : null);
  };

  let columns: { brand: string; x: number; xEnd: number }[] = [];
  let misses = 0;
  let page = 0;
  for (const line of lines) {
    if (line.page !== page) {
      page = line.page;
      misses = Math.min(misses, 3); // una tabla puede seguir en la página siguiente
    }

    // 1. ¿Cabecera de la leyenda?
    const header = headerColumns(line, docBrand);
    if (header.length) {
      columns = header;
      misses = 0;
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
        return c ? [c] : [];
      });
      const brand = hits.some((c) => c.brand === 'dmc') ? 'dmc' : hits[0]?.brand;
      for (const c of hits.filter((h) => h.brand === brand)) {
        push({ brand: c.brand, code: c.code, page: line.page, line: line.text, how: 'column' });
        hit = true;
      }
      if (!hit && ++misses >= 6) columns = [];
      else if (hit) misses = 0;
    }

    // 3. «DMC 310», «Anchor 403»… dentro del texto
    for (const m of line.text.matchAll(INLINE)) {
      const brand = BRAND_WORDS[clean(m[1]).replace('luca-s', 'lucas')] ?? 'dmc';
      const c = lookup(brand, m[2]);
      if (c) {
        push({ brand: c.brand, code: c.code, page: line.page, line: line.text, how: 'inline' });
        hit = true;
      }
    }

    // 4. Sin cabecera reconocible: «310 Black», «3713 Salmon Very Light» (código + su nombre DMC)
    if (!hit) {
      const t = byName(line, cat, docBrand);
      if (t) push(t);
    }
  }

  return { colors: toDmcColors(threads, cat), threads, docBrand };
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

function headerColumns(line: Line, docBrand: string) {
  const words = line.tokens.map((t) => clean(t.text));
  if (words.length < 2 || words.length > 16) return [];
  // números en la línea: una fila de datos, no una cabecera
  if (line.tokens.some((t) => /^\d{2,}$/.test(t.text))) return [];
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
  // una cabecera con marcas necesita otra palabra de leyenda o al menos dos columnas de marca
  if (!cols.length) return [];
  const brandCols = cols.filter((c) => c.brand);
  if (!legend && brandCols.length < 2) return [];
  return cols;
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
    const entry = out.get(dmc.code) ?? { dmc: strip(dmc), sources: [], conversion: t.brand === 'dmc' ? null : best };
    entry.sources.push(t);
    out.set(dmc.code, entry);
  }
  return [...out.values()];
}
