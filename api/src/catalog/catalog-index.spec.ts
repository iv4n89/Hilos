import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CatalogIndex, RawColor, RawEquivalence } from './catalog-index';

function loadIndex() {
  const catalog = JSON.parse(readFileSync(join(__dirname, '../../prisma/data/catalog.json'), 'utf8'));
  const brands = catalog.brands.map((b: any, i: number) => ({ id: i + 1, description: null, ...b }));
  const colors: RawColor[] = catalog.colors.map((c: any, i: number) => ({ id: i + 1, brandCode: c.brand, code: c.code, name: c.name, hex: c.hex }));
  const key = new Map(colors.map((c) => [`${c.brandCode}|${c.code}`, c.id]));
  const eq: RawEquivalence[] = catalog.charts.map((e: any) => ({
    colorId: key.get(`${e.brand}|${e.code}`)!,
    dmcColorId: key.get(`dmc|${e.dmc}`)!,
    source: 'CHART',
  }));
  return new CatalogIndex(brands, colors, eq);
}

describe('CatalogIndex', () => {
  const index = loadIndex();

  it('encuentra códigos sin ceros a la izquierda y alias DMC', () => {
    expect(index.find('dmc', '0310')?.code).toBe('310');
    expect(index.find('dmc', 'white')?.code).toBe('BLANC');
    expect(index.find('madeira', '101')?.code).toBe('0101');
  });

  it('DMC es nativo', () => {
    const m = index.toDmc(index.find('dmc', '310')!);
    expect(m[0]).toMatchObject({ method: 'NATIVE', deltaE: 0 });
  });

  it('usa la carta antes que el color calculado (Cosmo no tiene hex propio)', () => {
    const cosmo = index.colorsOf('cosmo')[10];
    const m = index.toDmc(cosmo);
    expect(m[0].method).toBe('CHART');
    expect(cosmo.hexDerived).toBe(true);
  });

  it('convierte Anchor a DMC por color cuando no hay carta', () => {
    const anchor = index.find('anchor', '403')!;
    const m = index.toDmc(anchor);
    expect(m.length).toBeGreaterThan(0);
    expect(m.some((x) => x.color.code === '310')).toBe(true);
  });

  it('convierte entre dos marcas sin pasar por DMC', () => {
    const m = index.convert(index.find('anchor', '403')!, 'madeira');
    expect(m.length).toBeGreaterThan(0);
    expect(m.every((x) => x.color.brand === 'madeira')).toBe(true);
    expect(m[0].deltaE!).toBeLessThan(10);
  });

  it('busca por código y por nombre', () => {
    expect(index.search('dmc', '31')[0].code).toBe('31');
    expect(index.search('dmc', 'salmon').length).toBeGreaterThan(3);
  });

  it('desde un hex libre', () => {
    const m = index.fromHex('#000000');
    expect(m[0].color.code).toBe('310');
  });
});
