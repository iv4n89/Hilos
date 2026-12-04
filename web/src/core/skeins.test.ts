import { describe, expect, it } from 'vitest';
import { DEFAULT_SKEIN_SETTINGS as D, neededSkeins, skeinsFor, stitchesPerSkein } from './skeins';

describe('madejas', () => {
  it('rinde más en tela más fina y con menos hebras', () => {
    expect(stitchesPerSkein({ ...D, fabricCount: 14, strands: 2 })).toBe(1800);
    expect(stitchesPerSkein({ ...D, fabricCount: 18, strands: 2 })).toBeGreaterThan(1800);
    expect(stitchesPerSkein({ ...D, fabricCount: 14, strands: 3 })).toBe(1200);
  });

  it('petit point: tela fina sobre 1 hilo y medio punto', () => {
    // lino 40 sobre 1, 1 hebra, cruz completa: 1800 × 40/14 × 2
    expect(Math.round(stitchesPerSkein({ ...D, fabricCount: 40, strands: 1 }))).toBe(10286);
    // el medio punto rinde el doble que la cruz
    expect(stitchesPerSkein({ ...D, fabricCount: 40, strands: 1, stitch: 'half' })).toBeCloseTo(2 * stitchesPerSkein({ ...D, fabricCount: 40, strands: 1 }));
    // ajustes guardados antes de existir el tipo de punto: cruz completa
    expect(stitchesPerSkein({ fabricCount: 14, strands: 2, margin: 0 })).toBe(1800);
  });

  it('redondea hacia arriba con el margen', () => {
    const s = { ...D, margin: 0 };
    expect(skeinsFor(1, s)).toBe(1);
    expect(skeinsFor(1800, s)).toBe(1);
    expect(skeinsFor(1801, s)).toBe(2);
    expect(skeinsFor(1600, { ...s, margin: 0.2 })).toBe(2); // 1920 puntos con margen
    expect(skeinsFor(0, s)).toBe(0);
  });

  it('usa las madejas de la leyenda si las trae', () => {
    expect(neededSkeins({ stitches: 100, skeins: 2 }, D)).toBe(2);
    expect(neededSkeins({ stitches: null, skeins: 0.5 }, D)).toBe(1);
    expect(neededSkeins({ stitches: 4000, skeins: null }, D)).toBe(3);
    expect(neededSkeins({ stitches: null, skeins: null }, D)).toBeNull();
  });
});
