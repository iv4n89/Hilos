/** Cálculo de la tela necesaria para un diseño. */
export interface FabricInput {
  /** puntos de ancho y alto del diseño */
  w: number;
  h: number;
  /** puntos por pulgada efectivos (lino 28 sobre 2 = 14) */
  fabricCount: number;
  /** margen por cada lado, en cm */
  marginCm: number;
}

export interface FabricResult {
  /** tamaño del bordado en cm y en pulgadas */
  designCm: { w: number; h: number };
  designIn: { w: number; h: number };
  /** trozo mínimo de tela (bordado + márgenes), en cm enteros redondeados hacia arriba */
  pieceCm: { w: number; h: number };
  /** si se compra por metro: largo a pedir según el ancho de la pieza (null si no cabe) */
  byWidth: { width: number; length: number | null }[];
}

const CM_PER_IN = 2.54;
/** Anchos de tela por metro habituales */
export const BOLT_WIDTHS = [110, 140, 150];

const round1 = (n: number) => Math.round(n * 10) / 10;

export function fabricFor({ w, h, fabricCount, marginCm }: FabricInput): FabricResult {
  const inW = w / fabricCount;
  const inH = h / fabricCount;
  const cmW = inW * CM_PER_IN;
  const cmH = inH * CM_PER_IN;
  const piece = { w: Math.ceil(cmW + 2 * marginCm), h: Math.ceil(cmH + 2 * marginCm) };
  const short = Math.min(piece.w, piece.h);
  const long = Math.max(piece.w, piece.h);
  return {
    designCm: { w: round1(cmW), h: round1(cmH) },
    designIn: { w: round1(inW), h: round1(inH) },
    pieceCm: piece,
    // se coloca el lado largo a lo ancho si cabe (se compra menos largo); si no, el corto
    byWidth: BOLT_WIDTHS.map((width) => ({ width, length: long <= width ? short : short <= width ? long : null })),
  };
}
