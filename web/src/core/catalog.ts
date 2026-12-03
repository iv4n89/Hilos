import data from './catalog.json';
import { CatalogIndex, type BrandInfo, type RawColor, type RawEquivalence } from './catalog-index';

interface CatalogFile {
  brands: { code: string; name: string; hasHex: boolean; description?: string }[];
  colors: { brand: string; code: string; name: string | null; hex: string | null }[];
  charts: { brand: string; code: string; dmc: string; approx?: boolean }[];
}

/** Construye el índice del catálogo empaquetado (sin red). */
export function buildCatalog(file: CatalogFile = data as CatalogFile): CatalogIndex {
  const brands: BrandInfo[] = file.brands.map((b, i) => ({ id: i + 1, code: b.code, name: b.name, description: b.description ?? null, hasHex: b.hasHex }));
  const colors: RawColor[] = file.colors.map((c, i) => ({ id: i + 1, brandCode: c.brand, code: c.code, name: c.name, hex: c.hex }));
  const ids = new Map(colors.map((c) => [`${c.brandCode}|${c.code}`, c.id]));
  const equivalences: RawEquivalence[] = [];
  for (const e of file.charts) {
    const colorId = ids.get(`${e.brand}|${e.code}`);
    const dmcColorId = ids.get(`dmc|${e.dmc}`);
    if (colorId && dmcColorId) equivalences.push({ colorId, dmcColorId, source: 'CHART', approx: e.approx });
  }
  return new CatalogIndex(brands, colors, equivalences);
}

let instance: CatalogIndex | null = null;
export function catalog(): CatalogIndex {
  instance ??= buildCatalog();
  return instance;
}
