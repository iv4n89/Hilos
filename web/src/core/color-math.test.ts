import { describe, expect, it } from 'vitest';
import { deltaE2000, hexToLab, normalizeHex } from './color-math';

describe('color-math', () => {
  it('CIEDE2000 coincide con los datos de prueba de Sharma', () => {
    const cases: [number[], number[], number][] = [
      [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
      [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0],
      [[50, 2.5, 0], [56, -27, -3], 31.903],
      [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
      [[22.7233, 20.0904, -46.694], [23.0331, 14.973, -42.5619], 2.0373],
    ];
    for (const [a, b, expected] of cases) {
      const r = deltaE2000({ L: a[0], a: a[1], b: a[2] }, { L: b[0], a: b[1], b: b[2] });
      expect(r).toBeCloseTo(expected, 3);
    }
  });

  it('convierte hex a Lab', () => {
    const white = hexToLab('#FFFFFF');
    expect(white.L).toBeCloseTo(100, 1);
    expect(Math.abs(white.a)).toBeLessThan(0.01);
    const black = hexToLab('#000000');
    expect(black.L).toBeCloseTo(0, 5);
  });

  it('normaliza hex', () => {
    expect(normalizeHex('fff')).toBe('#FFFFFF');
    expect(normalizeHex('#a1b2c3')).toBe('#A1B2C3');
    expect(normalizeHex('xyz')).toBeNull();
  });
});
