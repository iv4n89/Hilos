import { describe, expect, it } from 'vitest';
import { buildCatalog } from './catalog';
import { countChart } from './chart';
import { findPatternColors, type TextPiece } from './pattern';

const cat = buildCatalog();
const CELL = 9;

/** Leyenda: símbolo (fuente «sym») + código DMC (fuente «txt»). */
function legendPage(rows: [string, string, string?][]): TextPiece[] {
  const t = (str: string, x: number, y: number, font: string): TextPiece => ({ str, x, y, width: str.length * 5, height: 10, font });
  return [
    t('Symbol', 40, 80, 'txt'),
    t('DMC', 100, 80, 'txt'),
    t('Name', 160, 80, 'txt'),
    ...rows.flatMap(([sym, code, font], i) => [t(sym, 42, 100 + i * 14, font ?? 'sym'), t(code, 100, 100 + i * 14, 'txt')]),
  ];
}

/**
 * Página de cuadrícula: `grid` son filas de símbolos que empiezan en la celda (col0, row0)
 * (numeración desde 1), con los números 10, 20… en el borde superior e izquierdo.
 */
function chartPage(grid: string[], col0: number, row0: number, font = 'sym'): TextPiece[] {
  const x0 = 60;
  const y0 = 60;
  const pieces: TextPiece[] = [];
  grid.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      if (ch !== ' ') pieces.push({ str: ch, x: x0 + c * CELL + 2, y: y0 + r * CELL + 1, width: 5, height: 7, font });
    }),
  );
  const cols = [...grid[0]].length;
  for (let c = 0; c < cols; c++) {
    const n = col0 + c;
    if (n % 10 === 0) pieces.push({ str: String(n), x: x0 + c * CELL + CELL - 4, y: y0 - 12, width: 8, height: 6, font: 'txt' });
  }
  for (let r = 0; r < grid.length; r++) {
    const n = row0 + r;
    if (n % 10 === 0) pieces.push({ str: String(n), x: x0 - 16, y: y0 + r * CELL + 1, width: 8, height: 6, font: 'txt' });
  }
  return pieces;
}

const rowsOf = (w: number, h: number, f: (c: number, r: number) => string) =>
  Array.from({ length: h }, (_, r) => Array.from({ length: w }, (_, c) => f(c, r)).join(''));

describe('conteo de la cuadrícula', () => {
  it('cuenta cada símbolo y no repite la columna compartida entre páginas', () => {
    // patrón de 40×20: X en la mitad izquierda, O en la derecha.
    // Página 1: columnas 1-21; página 2: columnas 21-40 (la 21 se repite)
    const sym = (c: number) => (c <= 20 ? 'X' : 'O');
    const p1 = chartPage(rowsOf(21, 20, (c) => sym(c + 1)), 1, 1);
    const p2 = chartPage(rowsOf(20, 20, (c) => sym(c + 21)), 21, 1);
    const legend = legendPage([
      ['X', '310'],
      ['O', '321'],
    ]);
    const pages = [legend, p1, p2];
    const found = findPatternColors(pages, cat);
    // las filas de la cuadrícula no se leen como leyenda
    expect(found.colors.map((c) => c.dmc.code)).toEqual(['310', '321']);
    const r = countChart(pages, found.symbols)!;
    expect(r.byThread.get('dmc|310')).toBe(400);
    expect(r.byThread.get('dmc|321')).toBe(400);
    expect(r.total).toBe(800);
    expect(r.conflicts).toBe(0);
    expect(r.pages).toBe(2);
    expect(r.size).toEqual({ w: 40, h: 20 });
  });

  it('el mismo carácter en dos fuentes son dos colores', () => {
    const pages = [
      legendPage([
        ['1', '310', 'symA'],
        ['1', '321', 'symB'],
      ]),
      [...chartPage(rowsOf(20, 10, () => '1'), 1, 1, 'symA'), ...chartPage(rowsOf(20, 10, () => '1'), 1, 11, 'symB').map((p) => ({ ...p, y: p.y + 10 * CELL }))],
    ];
    // las etiquetas de la segunda mitad están desplazadas: se recolocan en la misma rejilla
    const found = findPatternColors(pages, cat);
    const r = countChart(pages, found.symbols)!;
    expect(r.byThread.get('dmc|310')).toBe(200);
    expect(r.byThread.get('dmc|321')).toBe(200);
  });

  it('sin números en el borde cuenta todo (aproximado)', () => {
    const page = chartPage(rowsOf(10, 10, () => 'X'), 1, 1).filter((p) => p.font === 'sym');
    const pages = [legendPage([['X', '310']]), page];
    const r = countChart(pages, findPatternColors(pages, cat).symbols)!;
    expect(r.total).toBe(100);
    expect(r.pagesWithoutGrid).toBe(1);
  });

  it('sin fuente de símbolos propia no cuenta nada', () => {
    const pages = [legendPage([['X', '310', 'txt']]), chartPage(rowsOf(10, 10, () => 'X'), 1, 1, 'txt')];
    expect(countChart(pages, findPatternColors(pages, cat).symbols)).toBeNull();
  });
});
