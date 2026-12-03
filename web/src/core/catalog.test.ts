import { describe, expect, it } from 'vitest';
import { buildCatalog } from './catalog';

describe('catálogo', () => {
  const index = buildCatalog();

  it('carga todas las marcas', () => {
    expect(index.colorsOf('dmc')).toHaveLength(489);
    expect(index.brands.map((b) => b.code)).toEqual(['dmc', 'anchor', 'madeira', 'ariadna', 'cosmo', 'lucas', 'jpcoats']);
  });

  it('encuentra códigos sin ceros a la izquierda y alias DMC', () => {
    expect(index.find('dmc', '0310')?.code).toBe('310');
    expect(index.find('dmc', 'white')?.code).toBe('BLANC');
    expect(index.find('madeira', '101')?.code).toBe('0101');
  });

  it('usa la carta antes que el color calculado', () => {
    const m = index.toDmc(index.find('anchor', '403')!);
    expect(m[0]).toMatchObject({ method: 'CHART', color: { code: '310' } });
  });

  it('Cosmo no tiene hex propio: lo hereda de su DMC', () => {
    const cosmo = index.colorsOf('cosmo')[10];
    expect(cosmo.hexDerived).toBe(true);
    expect(index.toDmc(cosmo)[0].method).toBe('CHART');
  });

  it('convierte entre dos marcas', () => {
    const m = index.convert(index.find('anchor', '403')!, 'madeira');
    expect(m.every((x) => x.color.brand === 'madeira')).toBe(true);
    expect(m.some((x) => x.color.code === '2400')).toBe(true);
  });

  it('Luca-S: carta exacta y aproximada', () => {
    const exact = index.toDmc(index.find('lucas', '01')!);
    expect(exact[0]).toMatchObject({ method: 'CHART', color: { code: '3713' } });
    expect(exact[0].approx).toBeUndefined();
    const black = index.toDmc(index.find('lucas', 'black')!);
    expect(black[0]).toMatchObject({ method: 'CHART', approx: true, color: { code: '310' } });
    const anchor = index.convert(index.find('lucas', '01')!, 'anchor');
    expect(anchor[0].color.brand).toBe('anchor');
  });

  it('desde un color libre', () => {
    expect(index.fromHex('#000000')[0].color.code).toBe('310');
  });
});
