import { describe, expect, it } from 'vitest';
import type { PatternColor } from './pattern';
import { available, patternNeeds, reservations, shoppingList, usageOnFinish, type SavedPattern } from './project';

const color = (code: string, stitches: number | null, skeins: number | null = null): PatternColor => ({
  dmc: { id: 0, brand: 'dmc', code, name: null, hex: null, hexDerived: false },
  sources: [],
  conversion: null,
  stitches,
  skeins,
});

const pattern = (id: string, status: SavedPattern['status'], extra: Partial<SavedPattern> = {}): SavedPattern => ({
  id,
  name: `Patrón ${id}`,
  createdAt: '',
  updatedAt: '',
  status,
  pageCount: 1,
  // Aida 14, 2 hebras, sin margen: 1800 puntos por madeja
  settings: { fabricCount: 14, strands: 2, margin: 0 },
  colors: [color('310', 3000), color('321', null, 2), color('B5200', 100), color('666', null)],
  excluded: [],
  ...extra,
});

describe('proyectos', () => {
  it('lo que necesita cada color, con sustitutos y colores quitados', () => {
    const p = pattern('a', 'saved', { excluded: ['666'], subs: { B5200: 'BLANC' }, manual: { '321': 4000 } });
    expect(patternNeeds(p).map((n) => [n.color.dmc.code, n.use, n.need])).toEqual([
      ['310', '310', 2],
      ['321', '321', 3], // los puntos a mano mandan sobre las madejas de la leyenda
      ['B5200', 'BLANC', 1],
    ]);
  });

  it('solo reservan los proyectos en curso, y nunca el que estás mirando', () => {
    const list = [pattern('a', 'active', { subs: { B5200: 'BLANC' } }), pattern('b', 'active'), pattern('c', 'saved'), pattern('d', 'done')];
    const all = reservations(list);
    expect(all.get('310')).toEqual({ n: 4, by: [{ id: 'a', name: 'Patrón a', n: 2 }, { id: 'b', name: 'Patrón b', n: 2 }] });
    expect(all.get('BLANC')?.n).toBe(1);
    expect(all.get('B5200')?.n).toBe(1);
    expect(all.has('666')).toBe(false); // sin datos no se reserva nada
    expect(reservations(list, 'a').get('310')?.n).toBe(2);
  });

  it('madejas libres y lo que se descuenta al terminar', () => {
    const stock = new Map([
      ['310', 3],
      ['321', 5],
      ['BLANC', 0],
    ]);
    const free = available(stock, reservations([pattern('a', 'active')]));
    expect(free.get('310')).toBe(1);
    expect(free.get('321')).toBe(3);
    expect(free.get('B5200')).toBe(0);
    // al terminar se descuenta lo que pedía, sin pasar de lo que tienes
    expect(usageOnFinish(pattern('a', 'active', { subs: { B5200: 'BLANC' } }), stock)).toEqual({ '310': 2, '321': 2 });
  });

  it('lista de la compra conjunta', () => {
    const a = pattern('a', 'saved'); // 310: 2, 321: 2, B5200: 1, 666: ?
    const b = pattern('b', 'active', { subs: { B5200: 'BLANC' } });
    const c = pattern('c', 'active'); // en curso, fuera de la lista: aparta sus madejas
    const stock = new Map([
      ['310', 5],
      ['321', 1],
      ['BLANC', 1],
    ]);
    const list = shoppingList([a, b, c], new Set(['a', 'b']), stock);
    const by = Object.fromEntries(list.map((i) => [i.code, [i.missing, i.need, i.have, i.unknown, i.by.map((x) => x.id).join('')]]));
    expect(by).toEqual({
      '310': [1, 4, 3, false, 'ab'], // 5 menos 2 apartadas para c
      '321': [4, 4, 0, false, 'ab'], // la única que tienes está apartada para c
      B5200: [1, 1, 0, false, 'a'],
      '666': [1, 0, 0, true, 'ab'], // sin datos: al menos una
      // BLANC: b pide 1 y tienes 1 → no se compra
    });
  });
});
