import { strip, type CatalogColor, type CatalogIndex, type Match, type Method, type PublicColor } from './catalog-index';
import { deltaE2000, hexToLab, normalizeHex } from './color-math';

export type { Match, Method, PublicColor as Color };

export interface StoredItem {
  id: number;
  /** Código DMC (estable entre versiones del catálogo) */
  dmcCode: string;
  quantity: number;
  originBrand: string;
  originCode: string;
  originName: string | null;
  originHex: string | null;
  method: Method;
  deltaE: number | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryData {
  version: 1;
  nextId: number;
  items: StoredItem[];
}

export interface InventoryItem extends StoredItem {
  originBrandName: string;
}

export interface InventoryGroup {
  dmc: PublicColor;
  total: number;
  items: InventoryItem[];
}

export interface AddInput {
  brand: string;
  code: string;
  hex?: string;
  name?: string;
  dmcCode?: string;
  quantity: number;
  notes?: string;
}

export interface Resolution {
  origin: { brand: string; code: string; name: string | null; hex: string | null };
  dmc: PublicColor;
  method: Method;
  deltaE: number | null;
  candidates: Match[];
}

export type Filter = 'all' | 'in-stock' | 'empty';

export class InventoryError extends Error {}

export const emptyInventory = (): InventoryData => ({ version: 1, nextId: 1, items: [] });

const round = (n: number) => Math.round(n * 100) / 100;
const now = () => new Date().toISOString();
const clampQty = (n: number) => Math.min(999, Math.max(0, Math.trunc(n)));

/** Lógica del inventario. Muta `data`; quien la usa se encarga de persistirla. */
export class Inventory {
  private readonly cat: CatalogIndex;
  readonly data: InventoryData;

  constructor(cat: CatalogIndex, data: InventoryData) {
    this.cat = cat;
    this.data = data;
  }

  resolve(input: AddInput): Resolution {
    const brandKey = input.brand.trim().toLowerCase();
    const code = input.code.trim();
    if (!brandKey || !code) throw new InventoryError('Indica marca y número');
    const known = this.cat.brand(brandKey);
    const source = known ? this.cat.find(brandKey, code) : null;
    if (known && !source && !input.hex && !input.dmcCode) {
      throw new InventoryError(`No existe el color ${code} en ${known.name}. Indica su color o un DMC.`);
    }
    const hex = input.hex ? normalizeHex(input.hex) : (source?.hex ?? null);
    if (input.hex && !hex) throw new InventoryError('Color no válido (usa #RRGGBB)');
    const candidates: Match[] = source ? this.cat.toDmc(source) : hex ? this.cat.fromHex(hex, 'dmc', 5) : [];

    let dmc: CatalogColor;
    let method: Method;
    let deltaE: number | null;
    if (input.dmcCode) {
      const chosen = this.cat.find('dmc', input.dmcCode);
      if (!chosen) throw new InventoryError(`DMC ${input.dmcCode} no existe`);
      const fromList = candidates.find((c) => c.color.id === chosen.id);
      dmc = chosen;
      method = fromList?.method ?? 'MANUAL';
      deltaE = fromList?.deltaE ?? (hex && chosen.hex ? round(deltaE2000(hexToLab(hex), hexToLab(chosen.hex))) : null);
    } else {
      const best = candidates[0];
      if (!best) throw new InventoryError('Para una marca fuera del catálogo indica su color o el DMC equivalente');
      dmc = this.cat.byIdOrNull(best.color.id)!;
      method = best.method;
      deltaE = best.deltaE;
    }

    return {
      origin: {
        brand: known ? known.code : input.brand.trim(),
        code: source?.code ?? code.toUpperCase(),
        name: input.name?.trim() || source?.name || null,
        hex,
      },
      dmc: strip(dmc),
      method,
      deltaE,
      candidates,
    };
  }

  add(input: AddInput): { item: InventoryItem; conversion: Resolution } {
    const r = this.resolve(input);
    const qty = clampQty(input.quantity);
    const existing = this.data.items.find(
      (i) => i.dmcCode === r.dmc.code && i.originBrand === r.origin.brand && i.originCode === r.origin.code,
    );
    let item: StoredItem;
    if (existing) {
      existing.quantity = clampQty(existing.quantity + qty);
      if (input.notes?.trim()) existing.notes = input.notes.trim();
      existing.updatedAt = now();
      item = existing;
    } else {
      item = {
        id: this.data.nextId++,
        dmcCode: r.dmc.code,
        quantity: qty,
        originBrand: r.origin.brand,
        originCode: r.origin.code,
        originName: r.origin.name,
        originHex: r.origin.hex,
        method: r.method,
        deltaE: r.deltaE,
        notes: input.notes?.trim() || null,
        createdAt: now(),
        updatedAt: now(),
      };
      this.data.items.push(item);
    }
    return { item: this.present(item), conversion: r };
  }

  list(q = '', filter: Filter = 'all'): InventoryGroup[] {
    const groups = new Map<string, InventoryGroup>();
    for (const item of this.data.items) {
      const dmc = this.cat.find('dmc', item.dmcCode);
      if (!dmc) continue;
      const g = groups.get(dmc.code) ?? { dmc: strip(dmc), total: 0, items: [] };
      g.total += item.quantity;
      g.items.push(this.present(item));
      groups.set(dmc.code, g);
    }
    const query = q.trim().toLowerCase();
    return [...groups.values()]
      .filter((g) => (filter === 'in-stock' ? g.total > 0 : filter === 'empty' ? g.total === 0 : true))
      .filter(
        (g) =>
          !query ||
          g.dmc.code.toLowerCase().startsWith(query) ||
          g.dmc.name?.toLowerCase().includes(query) ||
          g.items.some((i) => i.originCode.toLowerCase().startsWith(query) || i.notes?.toLowerCase().includes(query)),
      )
      .sort((a, b) => compare(a.dmc.code, b.dmc.code));
  }

  stats() {
    const totals = new Map<string, number>();
    let skeins = 0;
    for (const i of this.data.items) {
      skeins += i.quantity;
      totals.set(i.dmcCode, (totals.get(i.dmcCode) ?? 0) + i.quantity);
    }
    const values = [...totals.values()];
    return {
      skeins,
      entries: this.data.items.length,
      dmcColors: values.filter((v) => v > 0).length,
      empty: values.filter((v) => v === 0).length,
      catalogSize: this.cat.colorsOf('dmc').length,
    };
  }

  update(id: number, patch: { quantity?: number; notes?: string; dmcCode?: string }): InventoryItem {
    const item = this.get(id);
    if (patch.dmcCode) {
      const dmc = this.cat.find('dmc', patch.dmcCode);
      if (!dmc) throw new InventoryError(`DMC ${patch.dmcCode} no existe`);
      if (dmc.code !== item.dmcCode) {
        const clash = this.data.items.find(
          (i) => i.id !== id && i.dmcCode === dmc.code && i.originBrand === item.originBrand && i.originCode === item.originCode,
        );
        if (clash) throw new InventoryError('Ya tienes ese mismo hilo asignado a ese DMC; ajusta la cantidad allí');
        item.dmcCode = dmc.code;
        item.method = item.originBrand === 'dmc' ? 'NATIVE' : 'MANUAL';
        item.deltaE = item.originHex && dmc.hex ? round(deltaE2000(hexToLab(item.originHex), hexToLab(dmc.hex))) : null;
      }
    }
    if (patch.quantity !== undefined) item.quantity = clampQty(patch.quantity);
    if (patch.notes !== undefined) item.notes = patch.notes.trim() || null;
    item.updatedAt = now();
    return this.present(item);
  }

  adjust(id: number, delta: number): InventoryItem {
    const item = this.get(id);
    item.quantity = clampQty(item.quantity + delta);
    item.updatedAt = now();
    return this.present(item);
  }

  /** +/- sobre un DMC: suma al hilo DMC propio; resta primero del DMC propio y luego del resto. */
  adjustDmc(code: string, delta: number) {
    const dmc = this.cat.find('dmc', code);
    if (!dmc) throw new InventoryError(`DMC ${code} no existe`);
    if (delta > 0) return this.add({ brand: 'dmc', code: dmc.code, quantity: delta });
    let remaining = -delta;
    const items = this.data.items
      .filter((i) => i.dmcCode === dmc.code && i.quantity > 0)
      .sort((a, b) => Number(b.originBrand === 'dmc') - Number(a.originBrand === 'dmc') || b.quantity - a.quantity);
    for (const item of items) {
      if (remaining <= 0) break;
      const take = Math.min(item.quantity, remaining);
      item.quantity -= take;
      item.updatedAt = now();
      remaining -= take;
    }
    return null;
  }

  remove(id: number) {
    this.get(id);
    this.data.items = this.data.items.filter((i) => i.id !== id);
  }

  toCsv(): string {
    const rows = [['dmc', 'nombre_dmc', 'hex_dmc', 'cantidad', 'marca_original', 'codigo_original', 'metodo', 'deltaE', 'notas']];
    for (const g of this.list()) {
      for (const i of g.items) {
        rows.push([g.dmc.code, g.dmc.name ?? '', g.dmc.hex ?? '', String(i.quantity), i.originBrandName, i.originCode, i.method, i.deltaE?.toString() ?? '', i.notes ?? '']);
      }
    }
    return rows.map((r) => r.map(csv).join(',')).join('\n') + '\n';
  }

  private get(id: number) {
    const item = this.data.items.find((i) => i.id === id);
    if (!item) throw new InventoryError('Entrada no encontrada');
    return item;
  }

  private present(item: StoredItem): InventoryItem {
    return { ...item, originBrandName: this.cat.brand(item.originBrand)?.name ?? item.originBrand };
  }
}

/** Valida y normaliza una copia de seguridad (JSON exportado por la app). */
export function parseBackup(text: string, cat: CatalogIndex): InventoryData {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new InventoryError('El fichero no es una copia de seguridad válida (JSON)');
  }
  const obj = raw as Partial<InventoryData> & { app?: string };
  if (!obj || obj.version !== 1 || !Array.isArray(obj.items)) throw new InventoryError('Formato de copia no reconocido');
  const methods: Method[] = ['NATIVE', 'CHART', 'COMPUTED', 'MANUAL'];
  const items: StoredItem[] = [];
  const seen = new Set<number>();
  let maxId = Math.max(0, ...(obj.items as Partial<StoredItem>[]).map((i) => Math.trunc(Number(i.id)) || 0));
  for (const i of obj.items as Partial<StoredItem>[]) {
    if (typeof i.dmcCode !== 'string' || !cat.find('dmc', i.dmcCode)) continue;
    let id = Math.trunc(Number(i.id));
    if (!(id > 0) || seen.has(id)) id = ++maxId;
    seen.add(id);
    items.push({
      id,
      dmcCode: cat.find('dmc', i.dmcCode)!.code,
      quantity: clampQty(Number(i.quantity) || 0),
      originBrand: String(i.originBrand ?? 'dmc'),
      originCode: String(i.originCode ?? i.dmcCode),
      originName: i.originName ?? null,
      originHex: i.originHex ? normalizeHex(i.originHex) : null,
      method: methods.includes(i.method as Method) ? (i.method as Method) : 'MANUAL',
      deltaE: typeof i.deltaE === 'number' ? i.deltaE : null,
      notes: i.notes ?? null,
      createdAt: i.createdAt ?? now(),
      updatedAt: i.updatedAt ?? now(),
    });
  }
  return { version: 1, nextId: Math.max(Number(obj.nextId) || 0, maxId + 1), items };
}

const csv = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
function compare(a: string, b: string) {
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  if (Number.isNaN(na) !== Number.isNaN(nb)) return Number.isNaN(na) ? -1 : 1;
  return a.localeCompare(b);
}
