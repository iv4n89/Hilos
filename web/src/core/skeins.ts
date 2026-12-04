/** Ajustes del cálculo de madejas. */
export interface SkeinSettings {
  /** puntos por pulgada de la tela (Aida 14 = 14; lino 28 sobre 2 hilos = 14) */
  fabricCount: number;
  /** hebras con las que se borda (una madeja tiene 6) */
  strands: number;
  /** margen para remates y desperdicio, en tanto por uno (0.2 = 20 %) */
  margin: number;
}

export const DEFAULT_SKEIN_SETTINGS: SkeinSettings = { fabricCount: 14, strands: 2, margin: 0.2 };

/**
 * Referencia: en Aida 14 a 2 hebras, una madeja DMC (8 m de 6 hebras) da para
 * unas 1.800 cruces completas. El gasto por cruz es proporcional al tamaño del
 * punto (1 / cuentas) y la madeja rinde 6 / hebras tramos de hilo.
 */
const BASE_STITCHES = 1800;
const BASE_COUNT = 14;
const BASE_STRANDS = 2;

export function stitchesPerSkein(s: SkeinSettings): number {
  return BASE_STITCHES * (s.fabricCount / BASE_COUNT) * (BASE_STRANDS / s.strands);
}

/** Madejas enteras necesarias para un número de puntos (al menos 1 si hay puntos). */
export function skeinsFor(stitches: number, s: SkeinSettings): number {
  if (!(stitches > 0)) return 0;
  return Math.max(1, Math.ceil((stitches * (1 + s.margin)) / stitchesPerSkein(s)));
}

/**
 * Madejas necesarias de un color del patrón: las que indique la leyenda si las trae
 * (redondeadas hacia arriba), si no, las calculadas por puntos; null si no hay datos.
 */
export function neededSkeins(color: { stitches: number | null; skeins: number | null }, s: SkeinSettings): number | null {
  if (color.skeins != null && color.skeins > 0) return Math.ceil(color.skeins);
  if (color.stitches != null && color.stitches > 0) return skeinsFor(color.stitches, s);
  return null;
}
