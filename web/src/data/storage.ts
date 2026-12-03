import { Preferences } from '@capacitor/preferences';
import { emptyInventory, type InventoryData } from '../core/inventory';

// Android: SharedPreferences (privado de la app, se conserva hasta desinstalar).
// Navegador: localStorage.
const KEY = 'hilos.inventory.v1';

export async function loadInventory(): Promise<InventoryData> {
  const { value } = await Preferences.get({ key: KEY });
  if (!value) return emptyInventory();
  try {
    const data = JSON.parse(value) as InventoryData;
    if (data?.version === 1 && Array.isArray(data.items)) return data;
  } catch {
    /* se aparta abajo */
  }
  // Nunca se pisa en silencio: se guarda aparte lo ilegible antes de empezar de cero
  await Preferences.set({ key: `${KEY}.corrupt.${Date.now()}`, value });
  return emptyInventory();
}

export async function saveInventory(data: InventoryData): Promise<void> {
  await Preferences.set({ key: KEY, value: JSON.stringify(data) });
}
