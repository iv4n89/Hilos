import { strip, type CatalogIndex, type PublicColor } from './catalog-index';
import { deltaE2000 } from './color-math';

export interface Substitute {
  dmc: PublicColor;
  deltaE: number;
  /** madejas que tienes de ese color */
  have: number;
}

/** Cómo de parecido es un sustituto, para enseñarlo con palabras. */
export function similarity(deltaE: number): string {
  if (deltaE < 2) return 'casi idéntico';
  if (deltaE < 5) return 'muy parecido';
  if (deltaE < 10) return 'parecido';
  return 'lejano';
}

/**
 * Colores DMC que ya tienes y que pueden sustituir a uno que te falta, del más parecido al menos.
 * `exclude` son los colores que no deben proponerse (los que ya usa el patrón y los que ya
 * sustituyen a otro): si no, dos colores del patrón acabarían bordados con el mismo hilo.
 */
export function substitutes(
  cat: CatalogIndex,
  dmcCode: string,
  stock: Map<string, number>,
  exclude: Set<string> = new Set(),
  { limit = 3, maxDeltaE = 10 }: { limit?: number; maxDeltaE?: number } = {},
): Substitute[] {
  const target = cat.find('dmc', dmcCode);
  if (!target?.lab) return [];
  const out: Substitute[] = [];
  for (const [code, have] of stock) {
    if (have <= 0 || code === target.code || exclude.has(code)) continue;
    const c = cat.find('dmc', code);
    if (!c?.lab) continue;
    const d = deltaE2000(target.lab, c.lab);
    if (d <= maxDeltaE) out.push({ dmc: strip(c), deltaE: Math.round(d * 10) / 10, have });
  }
  return out.sort((a, b) => a.deltaE - b.deltaE || b.have - a.have).slice(0, limit);
}

/** ΔE entre dos colores DMC (null si alguno no tiene color). */
export function dmcDistance(cat: CatalogIndex, a: string, b: string): number | null {
  const ca = cat.find('dmc', a);
  const cb = cat.find('dmc', b);
  return ca?.lab && cb?.lab ? Math.round(deltaE2000(ca.lab, cb.lab) * 10) / 10 : null;
}
