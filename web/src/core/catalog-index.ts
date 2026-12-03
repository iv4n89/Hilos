import { deltaE2000, hexToLab, normalizeHex, type Lab } from './color-math';

export type Method = 'NATIVE' | 'CHART' | 'COMPUTED' | 'MANUAL';

export interface BrandInfo {
  id: number;
  code: string;
  name: string;
  description: string | null;
  hasHex: boolean;
}

export interface CatalogColor {
  id: number;
  brand: string;
  code: string;
  name: string | null;
  /** Hex propio, o el de su equivalente DMC si la marca no publica color */
  hex: string | null;
  hexDerived: boolean;
  lab: Lab | null;
}

export interface Match {
  color: PublicColor;
  method: Method;
  /** CIEDE2000 entre origen y candidato (null si alguno no tiene color) */
  deltaE: number | null;
  /** La carta da esta equivalencia como aproximada (p. ej. Luca-S «≈») */
  approx?: boolean;
}

export type PublicColor = Omit<CatalogColor, 'lab'>;

export interface RawColor {
  id: number;
  brandCode: string;
  code: string;
  name: string | null;
  hex: string | null;
}

export interface RawEquivalence {
  colorId: number;
  dmcColorId: number;
  source: 'CHART' | 'MANUAL';
  approx?: boolean;
}

const DMC_ALIASES: Record<string, string> = { WHITE: 'BLANC', BLANCO: 'BLANC', CRUDO: 'ECRU' };

export const normCode = (code: string) => {
  const c = code.trim().toUpperCase();
  return /^\d+$/.test(c) ? String(Number(c)) : c;
};

const round = (n: number) => Math.round(n * 100) / 100;
export const strip = (c: CatalogColor): PublicColor => {
  const { lab, ...rest } = c;
  void lab;
  return rest;
};

/** Índice en memoria del catálogo: búsqueda, equivalencias y vecinos más cercanos. */
export class CatalogIndex {
  readonly brands: BrandInfo[];
  private readonly byId = new Map<number, CatalogColor>();
  private readonly byBrand = new Map<string, CatalogColor[]>();
  private readonly byBrandCode = new Map<string, CatalogColor>();
  /** colorId -> ids DMC según carta */
  private readonly chartToDmc = new Map<number, number[]>();
  /** dmcId -> ids de otras marcas según carta */
  private readonly chartFromDmc = new Map<number, number[]>();
  /** pares "colorId|dmcId" que la carta marca como aproximados */
  private readonly approxPairs = new Set<string>();

  constructor(brands: BrandInfo[], colors: RawColor[], equivalences: RawEquivalence[]) {
    this.brands = brands;
    for (const c of colors) {
      const hex = c.hex ? normalizeHex(c.hex) : null;
      const color: CatalogColor = {
        id: c.id,
        brand: c.brandCode,
        code: c.code,
        name: c.name,
        hex,
        hexDerived: false,
        lab: hex ? hexToLab(hex) : null,
      };
      this.byId.set(c.id, color);
      const list = this.byBrand.get(c.brandCode) ?? [];
      list.push(color);
      this.byBrand.set(c.brandCode, list);
      const key = `${c.brandCode}|${normCode(c.code)}`;
      if (!this.byBrandCode.has(key)) this.byBrandCode.set(key, color);
    }
    for (const e of equivalences) {
      push(this.chartToDmc, e.colorId, e.dmcColorId);
      push(this.chartFromDmc, e.dmcColorId, e.colorId);
      if (e.approx) this.approxPairs.add(`${e.colorId}|${e.dmcColorId}`);
    }
    // Marcas sin color propio: heredan el color del primer equivalente DMC
    for (const color of this.byId.values()) {
      if (color.hex) continue;
      const dmcId = this.chartToDmc.get(color.id)?.[0];
      const dmc = dmcId ? this.byId.get(dmcId) : undefined;
      if (dmc?.hex) {
        color.hex = dmc.hex;
        color.lab = dmc.lab;
        color.hexDerived = true;
      }
    }
    for (const list of this.byBrand.values()) list.sort(compareCodes);
  }

  get size() {
    return this.byId.size;
  }

  brand(code: string) {
    return this.brands.find((b) => b.code === code);
  }

  byIdOrNull(id: number) {
    return this.byId.get(id) ?? null;
  }

  find(brand: string, code: string): CatalogColor | null {
    let c = normCode(code);
    if (brand === 'dmc') c = DMC_ALIASES[c] ?? c;
    return this.byBrandCode.get(`${brand}|${c}`) ?? null;
  }

  colorsOf(brand: string): CatalogColor[] {
    return this.byBrand.get(brand) ?? [];
  }

  search(brand: string, query: string, limit = 30): CatalogColor[] {
    const list = this.colorsOf(brand);
    const q = query.trim().toLowerCase();
    if (!q) return list.slice(0, limit);
    const nq = normCode(q).toLowerCase();
    const scored: [number, CatalogColor][] = [];
    for (const c of list) {
      const code = c.code.toLowerCase();
      const ncode = normCode(c.code).toLowerCase();
      let score = -1;
      if (code === q || ncode === nq) score = 0;
      else if (code.startsWith(q) || ncode.startsWith(nq)) score = 1;
      else if (c.name?.toLowerCase().includes(q)) score = 2;
      if (score >= 0) scored.push([score, c]);
    }
    return scored
      .sort((a, b) => a[0] - b[0] || compareCodes(a[1], b[1]))
      .slice(0, limit)
      .map(([, c]) => c);
  }

  /** Candidatos más cercanos de una marca a un color Lab. */
  nearest(lab: Lab, brand: string, limit = 3, excludeIds: Set<number> = new Set()): Match[] {
    const target = this.brand(brand);
    const pool = this.colorsOf(brand).filter((c) => c.lab && !excludeIds.has(c.id) && (target?.hasHex ? !c.hexDerived : true));
    return pool
      .map((c) => ({ c, d: deltaE2000(lab, c.lab!) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, limit)
      .map(({ c, d }) => ({ color: strip(c), method: 'COMPUTED' as Method, deltaE: round(d) }));
  }

  /**
   * Equivalentes DMC de un color de cualquier marca, mejor primero.
   * Orden: el propio DMC > carta oficial > más cercanos por CIEDE2000.
   */
  toDmc(color: CatalogColor, computedLimit = 3): Match[] {
    if (color.brand === 'dmc') return [{ color: strip(color), method: 'NATIVE', deltaE: 0 }];
    return this.convert(color, 'dmc', computedLimit);
  }

  /** Conversión entre dos marcas cualesquiera (pasando por DMC cuando hay carta). */
  convert(source: CatalogColor, targetBrand: string, computedLimit = 3): Match[] {
    if (source.brand === targetBrand) return [{ color: strip(source), method: 'NATIVE', deltaE: 0 }];
    const results: Match[] = [];
    const seen = new Set<number>();
    const add = (c: CatalogColor | undefined | null, method: Method, approx = false) => {
      if (!c || seen.has(c.id)) return;
      seen.add(c.id);
      // Con un color heredado de su DMC (Cosmo, Luca-S…) el ΔE no significa nada
      const d = source.lab && c.lab && !source.hexDerived && !c.hexDerived ? round(deltaE2000(source.lab, c.lab)) : null;
      results.push({ color: strip(c), method, deltaE: d, ...(approx ? { approx: true } : {}) });
    };

    // 1. Carta: origen -> DMC (y DMC -> destino)
    const dmcIds = source.brand === 'dmc' ? [source.id] : this.chartToDmc.get(source.id) ?? [];
    const chartHits: { c: CatalogColor; approx: boolean }[] = [];
    for (const dmcId of dmcIds) {
      const legA = this.approxPairs.has(`${source.id}|${dmcId}`);
      if (targetBrand === 'dmc') chartHits.push({ c: this.byId.get(dmcId)!, approx: legA });
      else for (const id of this.chartFromDmc.get(dmcId) ?? []) {
        const c = this.byId.get(id);
        if (c?.brand === targetBrand) chartHits.push({ c, approx: legA || this.approxPairs.has(`${id}|${dmcId}`) });
      }
    }
    chartHits
      .sort((a, b) => Number(a.approx) - Number(b.approx) || dist(source, a.c) - dist(source, b.c))
      .forEach(({ c, approx }) => add(c, 'CHART', approx));

    // 2. Más cercanos por color: al color propio y al de su DMC de carta,
    //    porque los hex de cada fabricante no siempre son fiables (p. ej. negros).
    const anchors = [source.lab, ...(targetBrand === 'dmc' ? [] : dmcIds.map((id) => this.byId.get(id)?.lab))].filter(
      (l): l is Lab => !!l,
    );
    const pool = new Map<number, number>();
    for (const lab of anchors) {
      for (const m of this.nearest(lab, targetBrand, computedLimit, seen)) {
        pool.set(m.color.id, Math.min(pool.get(m.color.id) ?? Infinity, m.deltaE ?? Infinity));
      }
    }
    [...pool.entries()]
      .sort((a, b) => a[1] - b[1])
      .slice(0, computedLimit)
      .forEach(([id]) => add(this.byId.get(id), 'COMPUTED'));
    return results;
  }

  /** Para un hex libre (marca que no está en el catálogo). */
  fromHex(hex: string, targetBrand = 'dmc', limit = 5): Match[] {
    const h = normalizeHex(hex);
    if (!h) return [];
    return this.nearest(hexToLab(h), targetBrand, limit);
  }
}

function push(map: Map<number, number[]>, k: number, v: number) {
  const list = map.get(k) ?? [];
  if (!list.includes(v)) list.push(v);
  map.set(k, list);
}

function dist(a: CatalogColor, b: CatalogColor) {
  return a.lab && b.lab ? deltaE2000(a.lab, b.lab) : 0;
}

export function compareCodes(a: { code: string }, b: { code: string }) {
  const na = Number(a.code);
  const nb = Number(b.code);
  const aNum = !Number.isNaN(na);
  const bNum = !Number.isNaN(nb);
  if (aNum && bNum) return na - nb;
  if (aNum !== bNum) return aNum ? 1 : -1; // BLANC, ECRU, B5200 primero
  return a.code.localeCompare(b.code);
}
