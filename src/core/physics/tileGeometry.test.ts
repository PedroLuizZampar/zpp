import { describe, expect, it } from 'vitest';
import { GRID_COLS, GRID_ROWS } from '../constants';
import { parseLevel } from '../level';
import { arcOf, diagonalOf, isSolid, orthoEdges } from './tileGeometry';
import { LinearSegment } from './segments';
import { TileWorld } from './world';

describe('geometria de colisão dos tiles', () => {
  it('tile cheio tem só as bordas externas', () => {
    expect(orthoEdges(1)).toEqual({ hor: [-1, -1, 0, 0, 1, 1], ver: [-1, -1, 0, 0, 1, 1] });
  });

  it('diagonais deixam o lado vazio à frente do segmento', () => {
    for (let id = 0; id < 34; id++) {
      const d = diagonalOf(id);
      if (!d) continue;
      const seg = new LinearSegment(d.p1[0], d.p1[1], d.p2[0], d.p2[1]);
      // Um ponto vazio perto do meio do segmento não pode estar "atrás" dele.
      const mx = (d.p1[0] + d.p2[0]) / 2;
      const my = (d.p1[1] + d.p2[1]) / 2;
      const empty = [[mx + 2, my + 2], [mx - 2, my - 2], [mx + 2, my - 2], [mx - 2, my + 2]].find(
        ([x, y]) => !isSolid(id, x!, y!),
      )!;
      expect(seg.closestPoint(empty[0]!, empty[1]!).backFacing).toBe(false);
    }
  });

  it('só luas e tubos têm arco', () => {
    for (let id = 0; id < 34; id++) expect(arcOf(id) !== null).toBe(id >= 10 && id <= 17);
  });

  it('emendas entre tiles sólidos não viram segmento', () => {
    const tiles = Array.from({ length: GRID_ROWS }, () => '1'.repeat(GRID_COLS));
    const world = new TileWorld(parseLevel({ nome: 't', tiles, entidades: [] }));
    // No meio de uma área toda sólida não há nada para colidir.
    expect(world.segmentsIn(400, 300, 420, 320)).toHaveLength(0);
  });

  it('sala vazia: a borda tem segmentos voltados para dentro', () => {
    const tiles = Array.from({ length: GRID_ROWS }, () => '0'.repeat(GRID_COLS));
    const world = new TileWorld(parseLevel({ nome: 't', tiles, entidades: [] }));
    const c = world.closestPoint(30, 300, 10);
    expect(c.side).toBe(1);
    expect(c.x).toBe(24);
  });
});
