// Capa de datos local: misma interfaz que tenía la API, pero todo ocurre en el
// dispositivo (catálogo empaquetado + inventario guardado en el teléfono).
import { catalog } from './core/catalog';
import { strip } from './core/catalog-index';
import { normalizeHex } from './core/color-math';
import { Inventory, parseBackup, type AddInput, type Filter } from './core/inventory';
import { gridToDmc } from './core/preview';
import { countChart } from './core/chart';
import { findPatternColors, toDmcColors } from './core/pattern';
import { loadInventory, saveInventory } from './data/storage';

export type { PatternColor, PatternThread } from './core/pattern';
export type { AddInput, Color, InventoryGroup, InventoryItem, Match, Method, Resolution } from './core/inventory';
export type Stats = ReturnType<Inventory['stats']>;

export interface Brand {
  id: number;
  code: string;
  name: string;
  description: string | null;
  hasHex: boolean;
  colorCount: number;
}

export interface Conversion {
  source: { brand: string | null; code: string | null; name: string | null; hex: string | null; hexDerived: boolean };
  results: { brand: string; matches: import('./core/inventory').Match[] }[];
}

let inventory: Promise<Inventory> | null = null;
const getInventory = () => (inventory ??= loadInventory().then((data) => new Inventory(catalog(), data)));

// Las escrituras van en cola para que nunca se pisen entre sí
let queue: Promise<unknown> = Promise.resolve();
function mutate<T>(fn: (inv: Inventory) => T): Promise<T> {
  const run = queue.then(async () => {
    const inv = await getInventory();
    const result = fn(inv);
    await saveInventory(inv.data);
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}

export const api = {
  brands: async (): Promise<Brand[]> => {
    const ix = catalog();
    return ix.brands.map((b) => ({ ...b, colorCount: ix.colorsOf(b.code).length }));
  },

  search: async (brand: string, q: string, limit = 12) => catalog().search(brand, q, limit).map(strip),

  convert: async (params: { from?: string; code?: string; hex?: string; to?: string }): Promise<Conversion> => {
    const ix = catalog();
    const targets = params.to ? [params.to] : ix.brands.map((b) => b.code);
    if (params.hex) {
      const hex = normalizeHex(params.hex);
      if (!hex) throw new Error('Color no válido');
      return {
        source: { brand: null, code: null, name: null, hex, hexDerived: false },
        results: targets.map((t) => ({ brand: t, matches: ix.fromHex(hex, t, 3) })),
      };
    }
    const source = params.from && params.code ? ix.find(params.from, params.code) : null;
    if (!source) throw new Error(`No existe el color ${params.code ?? ''} en ${ix.brand(params.from ?? '')?.name ?? params.from}`);
    return {
      source: strip(source),
      results: targets.filter((t) => t !== source.brand).map((t) => ({ brand: t, matches: ix.convert(source, t) })),
    };
  },

  inventory: async (q: string, filter: string) => (await getInventory()).list(q, filter as Filter),
  stats: async () => (await getInventory()).stats(),
  preview: async (input: AddInput) => (await getInventory()).resolve(input),
  add: (input: AddInput) => mutate((inv) => inv.add(input)),
  adjust: (id: number, delta: number) => mutate((inv) => inv.adjust(id, delta)),
  adjustDmc: (code: string, delta: number) => mutate((inv) => inv.adjustDmc(code, delta)),
  update: (id: number, data: { quantity?: number; notes?: string; dmcCode?: string }) => mutate((inv) => inv.update(id, data)),
  remove: (id: number) => mutate((inv) => inv.remove(id)),

  /** Lee un patrón en PDF y devuelve los colores DMC de su leyenda (y sus puntos). */
  analyzePattern: async (file: ArrayBuffer, onProgress?: (page: number, total: number) => void) => {
    const { readPdfText } = await import('./data/pdf');
    const text = await readPdfText(file, onProgress);
    const cat = catalog();
    const found = findPatternColors(text.pages, cat);
    // Si la leyenda no trae los puntos de todos los colores, se cuentan en la cuadrícula
    // (y también para medir el diseño si el patrón no dice su tamaño)
    let chart: { total: number; pages: number; approximate: boolean } | null = null;
    let size: { w: number; h: number; source: 'text' | 'chart' } | null = found.hints.size ? { ...found.hints.size, source: 'text' } : null;
    const missing = found.threads.filter((t) => t.stitches == null && t.skeins == null);
    // la cuadrícula se lee siempre que se pueda: además de contar, sirve para la vista previa
    const count = text.complete ? countChart(text.pages, found.symbols) : null;
    if (count && missing.length) {
      for (const t of missing) {
        const n = count.byThread.get(`${t.brand}|${t.code}`);
        if (n) Object.assign(t, { stitches: n, counted: true });
      }
      chart = { total: count.total, pages: count.pages, approximate: count.pagesWithoutGrid > 0 || count.conflicts > 0 };
    }
    if (!size && count?.size) size = { ...count.size, source: 'chart' };
    const colors = toDmcColors(found.threads, cat);
    const toDmc = new Map(colors.flatMap((c) => c.sources.map((t) => [`${t.brand}|${t.code}`, c.dmc.code] as const)));
    return {
      colors,
      grid: count?.grid ? gridToDmc(count.grid, toDmc) : null,
      hints: found.hints,
      chart,
      size,
      pageCount: text.pageCount,
      readPages: text.readPages.length,
      noText: text.noText,
    };
  },
  /** Color DMC añadido a mano a la lista de un patrón. */
  patternColor: async (dmcCode: string) => toDmcColors([{ brand: 'dmc', code: dmcCode, page: 0, line: '', how: 'inline' }], catalog())[0] ?? null,

  exportCsv: async () => (await getInventory()).toCsv(),
  exportBackup: async () => {
    const inv = await getInventory();
    return JSON.stringify({ app: 'hilos', exportedAt: new Date().toISOString(), ...inv.data }, null, 2);
  },
  /** Sustituye todo el inventario por el de la copia. Devuelve cuántas entradas se importaron. */
  importBackup: (text: string) =>
    mutate((inv) => {
      const data = parseBackup(text, catalog());
      inv.data.items = data.items;
      inv.data.nextId = data.nextId;
      return data.items.length;
    }),
};
