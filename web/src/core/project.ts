import type { PatternColor } from './pattern';
import { DEFAULT_SKEIN_SETTINGS, neededSkeins, type SkeinSettings } from './skeins';

/** guardado: solo revisado · active: en curso (reserva sus madejas) · done: terminado */
export type ProjectStatus = 'saved' | 'active' | 'done';

/** Un patrón guardado, con todo lo que se ha decidido sobre él. */
export interface SavedPattern {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: ProjectStatus;
  /** al terminarlo: madejas descontadas de cada DMC */
  used?: Record<string, number>;
  finishedAt?: string;
  name: string;
  pageCount: number;
  colors: PatternColor[];
  excluded: string[];
  settings?: SkeinSettings;
  /** puntos escritos a mano por color DMC */
  manual?: Record<string, number>;
  /** resumen del conteo de la cuadrícula, si se hizo */
  chart?: { total: number; pages: number; approximate: boolean } | null;
  /** tamaño del diseño en puntos: del texto del patrón, medido en la cuadrícula o escrito a mano */
  size?: { w: number; h: number; source: 'text' | 'chart' | 'manual' } | null;
  /** margen de tela por lado, en cm */
  frameMargin?: number;
  /** tela elegida en la lista (varias pueden tener la misma cuenta, como Aida 25 y lino 25 sobre 1) */
  fabricName?: string;
  /** colores sustituidos por otro que ya tienes: DMC del patrón → DMC que usarás */
  subs?: Record<string, string>;
  /** hay vista previa guardada */
  hasGrid?: boolean;
}

export interface ColorNeed {
  color: PatternColor;
  /** DMC con el que se borda: el del patrón o su sustituto */
  use: string;
  stitches: number | null;
  /** los puntos los escribiste tú */
  manual: boolean;
  /** madejas necesarias (null si no hay datos) */
  need: number | null;
}

/** Lo que necesita cada color del patrón (sin los quitados), con sus sustitutos aplicados. */
export function patternNeeds(p: SavedPattern): ColorNeed[] {
  const settings = p.settings ?? DEFAULT_SKEIN_SETTINGS;
  const manual = p.manual ?? {};
  const subs = p.subs ?? {};
  return p.colors
    .filter((c) => !p.excluded.includes(c.dmc.code))
    .map((c) => {
      const m = manual[c.dmc.code];
      const stitches = m ?? c.stitches ?? null;
      // los puntos escritos a mano mandan sobre las madejas de la leyenda
      const need = neededSkeins({ stitches, skeins: m != null ? null : (c.skeins ?? null) }, settings);
      return { color: c, use: subs[c.dmc.code] ?? c.dmc.code, stitches, manual: m != null, need };
    });
}

export interface Reservation {
  /** madejas reservadas en total */
  n: number;
  by: { id: string; name: string; n: number }[];
}

/**
 * Madejas apartadas por los proyectos en curso, por DMC (el que se borda, con sustitutos).
 * `exceptId`: el patrón que se está mirando no se reserva a sí mismo.
 */
export function reservations(patterns: SavedPattern[], exceptId?: string): Map<string, Reservation> {
  const out = new Map<string, Reservation>();
  for (const p of patterns) {
    if (p.status !== 'active' || p.id === exceptId) continue;
    const per = new Map<string, number>();
    for (const n of patternNeeds(p)) if (n.need) per.set(n.use, (per.get(n.use) ?? 0) + n.need);
    for (const [code, n] of per) {
      const r = out.get(code) ?? { n: 0, by: [] };
      r.n += n;
      r.by.push({ id: p.id, name: p.name, n });
      out.set(code, r);
    }
  }
  return out;
}

/** Madejas que quedan libres de cada DMC después de las reservas. */
export function available(stock: Map<string, number>, reserved: Map<string, Reservation>): Map<string, number> {
  const out = new Map(stock);
  for (const [code, r] of reserved) out.set(code, Math.max(0, (stock.get(code) ?? 0) - r.n));
  return out;
}

/** Madejas a descontar al terminar: lo que pedía cada color, sin pasar de lo que tienes. */
export function usageOnFinish(p: SavedPattern, stock: Map<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const n of patternNeeds(p)) if (n.need) out[n.use] = (out[n.use] ?? 0) + n.need;
  for (const code of Object.keys(out)) {
    out[code] = Math.min(out[code], stock.get(code) ?? 0);
    if (!out[code]) delete out[code];
  }
  return out;
}

export const newPatternId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
