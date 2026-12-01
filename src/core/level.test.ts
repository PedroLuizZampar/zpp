import { describe, expect, it } from 'vitest';
import mostruario from '../../levels/mostruario.json';
import { GRID_COLS, GRID_ROWS } from './constants';
import { packInput } from './input';
import { parseLevel, serializeLevel, tileIndex, type LevelData } from './level';
import { Simulation } from './sim';

const data = mostruario as LevelData;

describe('formato de fase', () => {
  it('lê a fase de exemplo com todos os 34 tiles', () => {
    const level = parseLevel(data);
    expect(level.tiles).toHaveLength(GRID_COLS * GRID_ROWS);
    expect(new Set(level.tiles).size).toBe(34);
    expect(level.materiais.get(tileIndex(30, 21))).toBe('gelo');
  });

  it('ida e volta preserva a fase', () => {
    expect(serializeLevel(parseLevel(data))).toEqual({ ...data, materiais: data.materiais ?? {} });
  });

  it('recusa linhas com tamanho errado e tiles inválidos', () => {
    expect(() => parseLevel({ ...data, tiles: data.tiles.slice(1) })).toThrow(/23 linhas/);
    const bad = [...data.tiles];
    bad[0] = 'y' + bad[0]!.slice(1);
    expect(() => parseLevel({ ...data, tiles: bad })).toThrow(/tile inválido/);
  });
});

describe('Simulation', () => {
  it('nasce no ponto do ninja e grava cada input como replay', () => {
    const sim = new Simulation(parseLevel(data));
    expect(sim.state.ninja).toEqual({ x: 14 * 6, y: 82 * 6 });
    sim.step(packInput(false, true, false));
    sim.step(packInput(false, true, true));
    expect(sim.state.frame).toBe(2);
    expect(sim.inputs).toEqual([0b010, 0b110]);
  });
});
