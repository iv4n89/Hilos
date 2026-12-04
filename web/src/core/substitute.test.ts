import { describe, expect, it } from 'vitest';
import { buildCatalog } from './catalog';
import { similarity, substitutes } from './substitute';

const cat = buildCatalog();

describe('sustituir un color por uno que ya tienes', () => {
  it('propone los más parecidos de tu inventario, el mejor primero', () => {
    const stock = new Map([
      ['BLANC', 2],
      ['3865', 1],
      ['310', 4],
    ]);
    const r = substitutes(cat, 'B5200', stock);
    expect(r.map((s) => s.dmc.code)).toEqual(['BLANC', '3865']);
    expect(r[0].deltaE).toBeLessThan(r[1].deltaE);
    expect(r[0].have).toBe(2);
  });

  it('no propone colores agotados, excluidos, el propio color ni los lejanos', () => {
    const stock = new Map([
      ['BLANC', 0],
      ['3865', 1],
      ['B5200', 3],
      ['310', 4],
    ]);
    expect(substitutes(cat, 'B5200', stock, new Set(['3865']))).toEqual([]);
  });

  it('un color desconocido no tiene sustitutos', () => {
    expect(substitutes(cat, 'XYZ', new Map([['310', 1]]))).toEqual([]);
  });

  it('describe la diferencia con palabras', () => {
    expect(similarity(1)).toBe('casi idéntico');
    expect(similarity(4)).toBe('muy parecido');
    expect(similarity(8)).toBe('parecido');
  });
});
