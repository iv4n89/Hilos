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
import { deleteGrid, deleteSymbols, getGrid, getSymbols, loadPatterns, putGrid, putSymbols, savePatterns } from './data/patterns';
import { newPatternId, type ProjectStatus, type SavedPattern } from './core/project';
import type { PatternGrid } from './core/preview';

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

let patterns: Promise<SavedPattern[]> | null = null;
const getPatterns = () => (patterns ??= loadPatterns());
/** Cambios en la lista de patrones, en la misma cola que el inventario. */
function mutatePatterns<T>(fn: (list: SavedPattern[]) => T | Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const list = await getPatterns();
    const result = await fn(list);
    await savePatterns(list);
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}

const STATUSES: ProjectStatus[] = ['saved', 'active', 'done'];
/** Patrones de una copia: solo los que tienen lo imprescindible. */
function parsePatterns(raw: unknown): SavedPattern[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.filter(
    (p): p is SavedPattern =>
      !!p && typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.colors) && Array.isArray(p.excluded) && STATUSES.includes(p.status),
  );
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
    const { readPdfText, renderCrops } = await import('./data/pdf');
    // pdf.js se queda con el buffer que lee: copia para recortar después los símbolos
    const copy = file.slice(0);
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
    // imagen del símbolo de cada color, tal como lo dibuja la leyenda (el primero que aparezca)
    const firstSymbol = new Map<string, (typeof found.symbols)[number]>();
    for (const s of found.symbols) {
      const dmc = toDmc.get(`${s.brand}|${s.code}`);
      if (dmc && !firstSymbol.has(dmc) && s.box.w > 0 && s.box.h > 0) firstSymbol.set(dmc, s);
    }
    let symbols: Record<string, string> = {};
    try {
      const entries = [...firstSymbol];
      const images = await renderCrops(
        copy,
        entries.map(([, s]) => ({ page: text.readPages[s.page - 1], ...s.box })),
      );
      symbols = Object.fromEntries(entries.flatMap(([dmc], i) => (images[i] ? [[dmc, images[i]!]] : [])));
    } catch {
      /* sin símbolos: las hojas para imprimir salen sin ellos */
    }
    return {
      colors,
      grid: count?.grid ? gridToDmc(count.grid, toDmc) : null,
      symbols,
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
    // los patrones van sin su vista previa (es grande y se rehace abriendo el PDF)
    const list = (await getPatterns()).map((p) => ({ ...p, hasGrid: false }));
    return JSON.stringify({ app: 'hilos', exportedAt: new Date().toISOString(), ...inv.data, patterns: list }, null, 2);
  },
  /** Sustituye el inventario (y los patrones, si la copia los trae) por los de la copia. */
  importBackup: async (text: string) => {
    const items = await mutate((inv) => {
      const data = parseBackup(text, catalog());
      inv.data.items = data.items;
      inv.data.nextId = data.nextId;
      return data.items.length;
    });
    const list = parsePatterns((JSON.parse(text) as { patterns?: unknown }).patterns);
    if (list) {
      await mutatePatterns(async (current) => {
        // las vistas previas de los patrones que siguen en la copia se conservan
        const keep = new Set(list.map((p) => p.id));
        for (const p of current) {
          if (keep.has(p.id)) continue;
          await deleteGrid(p.id).catch(() => undefined);
          await deleteSymbols(p.id).catch(() => undefined);
        }
        current.splice(0, current.length, ...list);
      });
    }
    return { items, patterns: list?.length ?? null };
  },

  // --- patrones guardados ---
  patterns: async () => [...(await getPatterns())].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  createPattern: (
    data: Omit<SavedPattern, 'id' | 'createdAt' | 'updatedAt' | 'status' | 'hasGrid'>,
    grid: PatternGrid | null,
    symbols: Record<string, string> = {},
  ) =>
    mutatePatterns(async (list) => {
      const at = new Date().toISOString();
      const p: SavedPattern = { ...data, id: newPatternId(), createdAt: at, updatedAt: at, status: 'saved' };
      try {
        if (grid) {
          await putGrid(p.id, grid);
          p.hasGrid = true;
        }
        if (Object.keys(symbols).length) await putSymbols(p.id, symbols);
      } catch {
        /* sin vista previa ni símbolos */
      }
      list.push(p);
      return p;
    }),
  savePattern: (p: SavedPattern) =>
    mutatePatterns((list) => {
      const i = list.findIndex((x) => x.id === p.id);
      const next = { ...p, updatedAt: new Date().toISOString() };
      if (i >= 0) list[i] = next;
      else list.push(next);
      return next;
    }),
  deletePattern: (id: string) =>
    mutatePatterns(async (list) => {
      const i = list.findIndex((x) => x.id === id);
      if (i >= 0) list.splice(i, 1);
      await deleteGrid(id).catch(() => undefined);
      await deleteSymbols(id).catch(() => undefined);
    }),
  /** Imágenes de los símbolos de la leyenda por DMC (vacío si no se pudieron recortar). */
  patternSymbols: async (id: string) => {
    try {
      return (await getSymbols(id)) ?? {};
    } catch {
      return {};
    }
  },
  patternGrid: async (id: string) => {
    try {
      return await getGrid(id);
    } catch {
      return null;
    }
  },
  /** Termina un proyecto: descuenta las madejas usadas de tu inventario. */
  finishProject: async (id: string, used: Record<string, number>) => {
    await mutate((inv) => {
      for (const [code, n] of Object.entries(used)) if (n > 0) inv.adjustDmc(code, -n);
    });
    return mutatePatterns((list) => {
      const p = list.find((x) => x.id === id);
      if (p) Object.assign(p, { status: 'done', used, finishedAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
      return p;
    });
  },
};
