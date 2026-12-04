import { describe, expect, it } from 'vitest';
import { buildCatalog } from './catalog';
import { findPatternColors, type TextPiece } from './pattern';

const cat = buildCatalog();

/** Construye una página a partir de filas de celdas [texto, x]. */
const page = (rows: [string, number][][], y0 = 100): TextPiece[] =>
  rows.flatMap((cells, i) => cells.map(([str, x]) => ({ str, x, y: y0 + i * 14, width: str.length * 5, height: 10 })));

describe('leyenda de un patrón', () => {
  it('tabla con cabecera Symbol / DMC / Name / Stitches', () => {
    const p = page([
      [['Gatito en la ventana', 50]],
      [['Symbol', 50], ['DMC', 110], ['Name', 160], ['Stitches', 400]],
      [['×', 55], ['310', 110], ['Black', 160], ['1234', 400]],
      [['◆', 55], ['3713', 110], ['Salmon Very Light', 160], ['87', 400]],
      [['○', 55], ['BLANC', 110], ['White', 160], ['12', 400]],
      [['Page 3', 300]],
    ]);
    const r = findPatternColors([p], cat);
    expect(r.colors.map((c) => c.dmc.code).sort()).toEqual(['310', '3713', 'BLANC']);
    // el número de puntadas no se confunde con un color
    expect(r.threads.every((t) => t.how === 'column')).toBe(true);
    // pero se lee como puntos de cada color
    const st = Object.fromEntries(r.colors.map((c) => [c.dmc.code, c.stitches]));
    expect(st).toEqual({ '310': 1234, '3713': 87, BLANC: 12 });
  });

  it('puntos con separador de miles, madejas y dos tablas lado a lado', () => {
    const p = page([
      [['Aida 16 count, use 2 strands', 50]],
      [['DMC', 40], ['Stitches', 90], ['Skeins', 150], ['DMC', 300], ['Stitches', 350], ['Skeins', 410]],
      [['310', 40], ['2,345', 90], ['2', 150], ['321', 300], ['1.500', 350], ['1', 410]],
      [['3865', 40], ['50', 90], ['0.5', 150], ['517', 300], ['12', 350], ['', 410]],
    ]);
    const r = findPatternColors([p], cat);
    const by = Object.fromEntries(r.colors.map((c) => [c.dmc.code, [c.stitches, c.skeins]]));
    expect(by).toEqual({ '310': [2345, 2], '3865': [50, 0.5], '321': [1500, 1], '517': [12, null] });
    expect(r.hints).toEqual({ fabricCount: 16, strands: 2, size: null });
  });

  it('el mismo color en dos tablas suma sus puntos', () => {
    const p = page([
      [['Full stitches', 40]],
      [['Symbol', 40], ['DMC', 100], ['Stitches', 200]],
      [['x', 40], ['310', 100], ['1000', 200]],
      [['Half stitches', 40]],
      [['Symbol', 40], ['DMC', 100], ['Stitches', 200]],
      [['/', 40], ['310', 100], ['200', 200]],
    ]);
    expect(findPatternColors([p], cat).colors[0].stitches).toBe(1200);
  });

  it('dos columnas de marca: usa cada una con su marca', () => {
    const p = page([
      [['Sym', 40], ['Anchor', 100], ['DMC', 170], ['Description', 230]],
      [['#', 40], ['403', 100], ['310', 170], ['Black', 230]],
      [['@', 40], ['1', 100], ['B5200', 170], ['Snow White', 230]],
    ]);
    const r = findPatternColors([p], cat);
    const codes = r.colors.map((c) => c.dmc.code);
    expect(codes).toContain('310');
    expect(codes).toContain('B5200');
    // la fila ya trae su DMC: la columna Anchor no añade colores aparte
    expect(r.threads.every((t) => t.brand === 'dmc')).toBe(true);
    expect(codes).toHaveLength(2);
  });

  it('leyenda Luca-S: convierte a DMC', () => {
    const p = page([
      [['Symbol', 40], ['Luca-S', 100], ['Name', 170], ['Strands', 300]],
      [['x', 40], ['01', 100], ['Salmon', 170], ['2', 300]],
      [['+', 40], ['S1011', 100], ['', 170], ['2', 300]],
    ]);
    const r = findPatternColors([p], cat);
    expect(r.docBrand).toBe('lucas');
    const salmon = r.colors.find((c) => c.sources.some((s) => s.brand === 'lucas' && s.code === '01'));
    expect(salmon?.dmc.code).toBe('3713');
    expect(salmon?.conversion?.method).toBe('CHART');
  });

  it('referencias en el texto: «DMC 321», «Anchor 403»', () => {
    const p = page([[['Use DMC 321 for the heart and Anchor 403 for the outline.', 50]]]);
    const r = findPatternColors([p], cat);
    expect(r.colors.map((c) => c.dmc.code).sort()).toEqual(['310', '321']);
  });

  it('sin cabecera: código seguido de su nombre DMC', () => {
    const p = page([
      [['■ 321 Red', 50]],
      [['▲ 3865 Winter White', 50]],
      [['Size 120 x 80 stitches, 14 count', 50]],
    ]);
    const r = findPatternColors([p], cat);
    expect(r.colors.map((c) => c.dmc.code).sort()).toEqual(['321', '3865']);
  });

  it('una tabla que sigue en otra página sin repetir la cabecera', () => {
    const p1 = page([
      [['Symbol', 50], ['DMC', 110], ['Name', 160]],
      [['×', 55], ['310', 110], ['Black', 160]],
    ]);
    const p2 = page([[['◆', 55], ['517', 110], ['Wedgwood Dark', 160]]], 60);
    const r = findPatternColors([p1, p2], cat);
    expect(r.colors.map((c) => c.dmc.code).sort()).toEqual(['310', '517']);
  });

  it('códigos con sus puntos entre paréntesis: «310 (12502 ct)»', () => {
    const p = page([
      [['Color Table (DMC)', 100]],
      [['Cross Stitch', 100]],
      [['310 (12502 ct)', 150], ['471 (1,248 ct)', 280]],
      [['939 (1097 ct)', 150]],
    ]);
    const st = Object.fromEntries(findPatternColors([p], cat).colors.map((c) => [c.dmc.code, c.stitches]));
    expect(st).toEqual({ '310': 12502, '471': 1248, '939': 1097 });
  });

  it('cabecera en dos líneas con tamaños de tela y la columna «Colour» como nombre', () => {
    const p = page([
      [['Sym', 40], ['N°', 100], ['Colour', 130], ['Name', 170]],
      [['!', 40], ['1', 100], ['White', 130], ['Tin', 170]],
      [['Thread', 30], ['Description', 64], ['N° of', 315]],
      [['DMC', 30], ['US names', 64], ['Stitches', 315], ['14', 360], ['ct', 373], ['aida', 386]],
      [['1', 30], ['White Tin', 64], ['1081', 315], ['5.4', 365]],
    ]);
    const r = findPatternColors([p], cat);
    expect(r.colors.map((c) => [c.dmc.code, c.stitches])).toEqual([['1', 1081]]);
  });

  it('solo propone la tela si el patrón menciona una', () => {
    const one = page([[['Fabric: 16 count Aida', 50]], [['DMC 310', 50]]]);
    const many = page([[['14 ct 120x80 stitches', 50]], [['18 ct 120x80 stitches', 50]], [['DMC 310', 50]]]);
    expect(findPatternColors([one], cat).hints.fabricCount).toBe(16);
    expect(findPatternColors([many], cat).hints.fabricCount).toBeNull();
  });

  it('petit point: una tela sobre 1 hilo cuenta entera', () => {
    const over2 = page([[['Fabric: 32 count linen', 50]], [['DMC 310', 50]]]);
    const over1 = page([[['Fabric: 32 count linen, stitched over 1 thread', 50]], [['DMC 310', 50]]]);
    const petit = page([[['Petit point on 40 count silk gauze', 50]], [['DMC 310', 50]]]);
    expect(findPatternColors([over2], cat).hints.fabricCount).toBe(16);
    expect(findPatternColors([over1], cat).hints.fabricCount).toBe(32);
    expect(findPatternColors([petit], cat).hints.fabricCount).toBe(40);
  });

  it('lee el tamaño del diseño en puntos', () => {
    const a = page([[['Fabric: Aida - 286 x 500 Stitches - 80 colours', 50]], [['DMC 310', 50]]]);
    const b = page([[['Stitch Count: 299w x 474h', 50]], [['Finished Size: 84.38 cm x 133.77 cm', 50]], [['DMC 310', 50]]]);
    const c = page([[['14 ct 450x450 Stitches (81.6 x 81.6 cm)', 50]], [['16 ct 450x450 Stitches (71.4 x 71.4 cm)', 50]], [['DMC 310', 50]]]);
    expect(findPatternColors([a], cat).hints.size).toEqual({ w: 286, h: 500 });
    expect(findPatternColors([b], cat).hints.size).toEqual({ w: 299, h: 474 });
    expect(findPatternColors([c], cat).hints.size).toEqual({ w: 450, h: 450 });
  });
});
