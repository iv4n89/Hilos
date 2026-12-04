import { describe, expect, it } from 'vitest';
import { fabricFor } from './fabric';

describe('tela', () => {
  it('mide el bordado como los diseñadores (450 puntos a 14 ct = 81,6 cm)', () => {
    const r = fabricFor({ w: 450, h: 450, fabricCount: 14, marginCm: 0 });
    expect(r.designCm).toEqual({ w: 81.6, h: 81.6 });
    expect(r.designIn).toEqual({ w: 32.1, h: 32.1 });
  });

  it('suma el margen a cada lado y redondea hacia arriba', () => {
    const r = fabricFor({ w: 286, h: 500, fabricCount: 14, marginCm: 7.5 });
    expect(r.designCm).toEqual({ w: 51.9, h: 90.7 });
    expect(r.pieceCm).toEqual({ w: 67, h: 106 });
  });

  it('largo a comprar por metro según el ancho de la tela', () => {
    const r = fabricFor({ w: 286, h: 500, fabricCount: 14, marginCm: 7.5 });
    // 106 cabe a lo ancho en 110: se piden 67 cm de largo
    expect(r.byWidth.find((b) => b.width === 110)?.length).toBe(67);
    const big = fabricFor({ w: 900, h: 900, fabricCount: 14, marginCm: 7.5 });
    // 179 × 179: no cabe en ningún ancho
    expect(big.byWidth.every((b) => b.length === null)).toBe(true);
    const tall = fabricFor({ w: 500, h: 900, fabricCount: 14, marginCm: 5 });
    // 101 × 174: el lado largo no cabe en 150, se coloca el corto a lo ancho
    expect(tall.byWidth.find((b) => b.width === 150)?.length).toBe(174);
  });
});
