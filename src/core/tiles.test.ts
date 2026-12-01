import { describe, expect, it } from 'vitest';
import { TILES, TILE_COUNT, polygonArea, tileShape } from './tiles';

const EXPECTED_AREA: Record<string, number> = {
  vazio: 0,
  cheio: 1,
  meio: 0.5,
  rampa45: 0.5,
  lua: Math.PI / 4,
  tubo: 1 - Math.PI / 4,
  suaveBaixa: 0.25,
  suaveAlta: 0.75,
  ingremeBaixa: 0.25,
  ingremeAlta: 0.75,
};

describe('tiles', () => {
  it('tem os 34 formatos', () => {
    expect(TILES).toHaveLength(TILE_COUNT);
    expect(TILE_COUNT).toBe(34);
  });

  it('cada formato tem a área da sua família', () => {
    for (const t of TILES) {
      // Arcos são aproximados por 24 segmentos no desenho.
      expect(Math.abs(polygonArea(t.polygon))).toBeCloseTo(EXPECTED_AREA[t.family]!, 2);
    }
  });

  it('todos os polígonos têm o mesmo sentido, para o preenchimento ficar certo', () => {
    for (const t of TILES.slice(1)) expect(polygonArea(t.polygon)).toBeGreaterThan(0);
  });

  it('todos os pontos ficam dentro da célula', () => {
    for (const t of TILES) {
      for (const [x, y] of t.polygon) {
        expect(x).toBeGreaterThanOrEqual(-1e-9);
        expect(x).toBeLessThanOrEqual(1 + 1e-9);
        expect(y).toBeGreaterThanOrEqual(-1e-9);
        expect(y).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
  });

  it('as 4 variantes de cada família são diferentes entre si', () => {
    for (let base = 2; base < TILE_COUNT; base += 4) {
      const keys = new Set(
        [0, 1, 2, 3].map((v) => JSON.stringify(tileShape(base + v).polygon.map(([x, y]) => [x.toFixed(3), y.toFixed(3)]).sort())),
      );
      expect(keys.size).toBe(4);
    }
  });

  it('recusa IDs fora da faixa', () => {
    expect(() => tileShape(34)).toThrow();
  });
});
