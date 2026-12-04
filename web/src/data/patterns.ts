import { Preferences } from '@capacitor/preferences';
import type { PatternGrid } from '../core/preview';
import { newPatternId, type SavedPattern } from '../core/project';

// Lista de patrones: en el mismo sitio que el inventario (SharedPreferences en Android),
// porque los proyectos en curso apartan madejas. Las cuadrículas de la vista previa son
// grandes y van en IndexedDB: si se perdieran, basta con volver a abrir el PDF.
const KEY = 'hilos.patterns.v1';
// versión anterior: un único patrón en localStorage
const OLD_KEY = 'hilos.pattern.v1';
const OLD_GRID_KEY = 'hilos.pattern.grid.v1';

export async function loadPatterns(): Promise<SavedPattern[]> {
  const { value } = await Preferences.get({ key: KEY });
  if (value) {
    try {
      const list = JSON.parse(value) as SavedPattern[];
      if (Array.isArray(list)) return list;
    } catch {
      /* se aparta abajo */
    }
    await Preferences.set({ key: `${KEY}.corrupt.${Date.now()}`, value });
    return [];
  }
  return migrate();
}

export async function savePatterns(list: SavedPattern[]): Promise<void> {
  await Preferences.set({ key: KEY, value: JSON.stringify(list) });
}

/** El patrón abierto de la versión anterior pasa a ser el primero de la lista. */
async function migrate(): Promise<SavedPattern[]> {
  let list: SavedPattern[] = [];
  try {
    const raw = localStorage.getItem(OLD_KEY);
    if (raw) {
      const old = JSON.parse(raw) as Omit<SavedPattern, 'id' | 'createdAt' | 'updatedAt' | 'status'>;
      const at = new Date().toISOString();
      const p: SavedPattern = { ...old, id: newPatternId(), createdAt: at, updatedAt: at, status: 'saved' };
      const grid = localStorage.getItem(OLD_GRID_KEY);
      if (grid) {
        try {
          await putGrid(p.id, JSON.parse(grid) as PatternGrid);
          p.hasGrid = true;
        } catch {
          /* sin vista previa */
        }
      }
      list = [p];
    }
  } catch {
    /* nada que migrar */
  }
  await savePatterns(list);
  try {
    localStorage.removeItem(OLD_KEY);
    localStorage.removeItem(OLD_GRID_KEY);
  } catch {
    /* da igual */
  }
  return list;
}

// --- cuadrículas en IndexedDB ---

let db: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  db ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('hilos', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('grids');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      db = null;
      reject(req.error);
    };
  });
  return db;
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const store = (await open()).transaction('grids', mode).objectStore('grids');
  return new Promise((resolve, reject) => {
    const req = run(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const getGrid = async (id: string) => ((await tx('readonly', (s) => s.get(id))) as PatternGrid | undefined) ?? null;
export const putGrid = (id: string, g: PatternGrid) => tx('readwrite', (s) => s.put(g, id)).then(() => undefined);
export const deleteGrid = (id: string) => tx('readwrite', (s) => s.delete(id)).then(() => undefined);

// imágenes de los símbolos de la leyenda, en el mismo almacén con otra clave
const symKey = (id: string) => `${id}:symbols`;
export const getSymbols = async (id: string) => ((await tx('readonly', (s) => s.get(symKey(id)))) as Record<string, string> | undefined) ?? null;
export const putSymbols = (id: string, symbols: Record<string, string>) => tx('readwrite', (s) => s.put(symbols, symKey(id))).then(() => undefined);
export const deleteSymbols = (id: string) => tx('readwrite', (s) => s.delete(symKey(id))).then(() => undefined);
