import { describe, expect, it } from 'vitest';
import { decodeGrid, gridToDmc, renderGrid } from './preview';

describe('vista previa del patrón', () => {
  // 4 × 2: dos hilos de marcas distintas que son el mismo DMC, una celda vacía y uno sin DMC
  const grid = {
    w: 4,
    h: 2,
    threads: ['dmc|310', 'anchor|403', 'dmc|321', 'x|1'],
    data: Uint16Array.from([1, 1, 2, 3, 0, 3, 3, 4]),
  };
  const toDmc = new Map([
    ['dmc|310', '310'],
    ['anchor|403', '310'],
    ['dmc|321', '321'],
  ]);

  it('pasa a DMC, comprime y recupera las celdas', () => {
    const g = gridToDmc(grid, toDmc);
    expect(g.palette).toEqual(['310', '321']);
    expect(g.rle).toBe('1.3,2,0,2.2,0');
    expect([...decodeGrid(g)]).toEqual([1, 1, 1, 2, 0, 2, 2, 0]);
  });

  it('pinta con los colores elegidos y resalta lo que cambia', () => {
    const g = gridToDmc(grid, toDmc);
    const cells = decodeGrid(g);
    const colorOf = (code: string) => (code === '321' ? { hex: '#ff0000', changed: true } : { hex: '#000000', changed: false });
    const px = renderGrid(g, cells, colorOf, { background: '#ffffff' });
    expect([...px.slice(0, 4)]).toEqual([0, 0, 0, 255]);
    expect([...px.slice(12, 16)]).toEqual([255, 0, 0, 255]);
    expect([...px.slice(16, 20)]).toEqual([255, 255, 255, 255]); // vacía: fondo
    const hl = renderGrid(g, cells, colorOf, { background: '#ffffff', highlight: true });
    expect(hl[0]).toBeGreaterThan(200); // el negro, que no cambia, queda muy claro
    expect([...hl.slice(12, 16)]).toEqual([255, 0, 0, 255]);
  });
});
