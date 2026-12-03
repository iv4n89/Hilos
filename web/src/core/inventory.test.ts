import { beforeEach, describe, expect, it } from 'vitest';
import { buildCatalog } from './catalog';
import { emptyInventory, Inventory, InventoryError, parseBackup } from './inventory';

const cat = buildCatalog();

describe('Inventory', () => {
  let inv: Inventory;
  beforeEach(() => {
    inv = new Inventory(cat, emptyInventory());
  });

  it('convierte otra marca a DMC guardando la referencia original', () => {
    const { item } = inv.add({ brand: 'anchor', code: '403', quantity: 2 });
    expect(item).toMatchObject({ dmcCode: '310', originBrand: 'anchor', originCode: '403', originBrandName: 'Anchor', method: 'CHART', quantity: 2 });
  });

  it('suma al mismo hilo y agrupa por DMC', () => {
    inv.add({ brand: 'anchor', code: '403', quantity: 1 });
    inv.add({ brand: 'anchor', code: '403', quantity: 2 });
    inv.add({ brand: 'dmc', code: '310', quantity: 1 });
    const [g] = inv.list();
    expect(g.dmc.code).toBe('310');
    expect(g.total).toBe(4);
    expect(g.items).toHaveLength(2);
  });

  it('marca fuera del catálogo con color libre', () => {
    const { item } = inv.add({ brand: 'Sullivans', code: '45001', hex: '#C0272D', quantity: 1 });
    expect(item).toMatchObject({ dmcCode: '347', originBrand: 'Sullivans', method: 'COMPUTED' });
  });

  it('permite elegir otro DMC candidato o uno manual', () => {
    expect(inv.add({ brand: 'anchor', code: '403', dmcCode: '3371', quantity: 1 }).item.method).toBe('COMPUTED');
    expect(inv.add({ brand: 'anchor', code: '46', dmcCode: '310', quantity: 1 }).item.method).toBe('MANUAL');
  });

  it('rechaza colores inexistentes', () => {
    expect(() => inv.add({ brand: 'anchor', code: '99999', quantity: 1 })).toThrow(InventoryError);
  });

  it('+/- por DMC resta primero del DMC propio y nunca baja de 0', () => {
    inv.add({ brand: 'anchor', code: '403', quantity: 1 });
    inv.add({ brand: 'dmc', code: '310', quantity: 1 });
    inv.adjustDmc('310', -1);
    const g = inv.list()[0];
    expect(g.items.find((i) => i.originBrand === 'dmc')!.quantity).toBe(0);
    inv.adjustDmc('310', -5);
    expect(inv.list()[0].total).toBe(0);
    expect(inv.list('', 'empty')).toHaveLength(1);
    expect(inv.list('', 'in-stock')).toHaveLength(0);
  });

  it('reasignar a otro DMC lo marca como manual', () => {
    const { item } = inv.add({ brand: 'anchor', code: '403', quantity: 1 });
    expect(inv.update(item.id, { dmcCode: '3799' })).toMatchObject({ dmcCode: '3799', method: 'MANUAL' });
  });

  it('busca por DMC, nombre y número original', () => {
    inv.add({ brand: 'anchor', code: '403', quantity: 1 });
    expect(inv.list('black')).toHaveLength(1);
    expect(inv.list('403')).toHaveLength(1);
    expect(inv.list('zzz')).toHaveLength(0);
  });

  it('exporta CSV', () => {
    inv.add({ brand: 'anchor', code: '403', quantity: 1, notes: 'caja, 2' });
    const csv = inv.toCsv().split('\n');
    expect(csv[0]).toContain('dmc,nombre_dmc');
    expect(csv[1]).toContain('"caja, 2"');
  });
});

describe('copias de seguridad', () => {
  it('ida y vuelta', () => {
    const inv = new Inventory(cat, emptyInventory());
    inv.add({ brand: 'anchor', code: '403', quantity: 3 });
    inv.add({ brand: 'dmc', code: 'blanc', quantity: 1 });
    const restored = parseBackup(JSON.stringify({ app: 'hilos', ...inv.data }), cat);
    expect(restored.items).toEqual(inv.data.items);
    expect(restored.nextId).toBe(inv.data.nextId);
  });

  it('rechaza ficheros que no son copias y repara ids duplicados', () => {
    expect(() => parseBackup('hola', cat)).toThrow(InventoryError);
    expect(() => parseBackup('{"version":2,"items":[]}', cat)).toThrow(InventoryError);
    const data = parseBackup(
      JSON.stringify({ version: 1, nextId: 1, items: [{ id: 1, dmcCode: '310', quantity: 2 }, { id: 1, dmcCode: '666', quantity: -4 }, { id: 2, dmcCode: 'NOPE' }] }),
      cat,
    );
    expect(data.items.map((i) => i.id)).toEqual([1, 3]);
    expect(data.items[1].quantity).toBe(0);
    expect(data.nextId).toBe(4);
  });
});
