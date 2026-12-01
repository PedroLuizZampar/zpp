import { describe, expect, it } from 'vitest';
import { parseLevel, type LevelData } from '../core/level';
import { Simulation } from '../core/sim';
import { INPUT_JUMP, INPUT_RIGHT } from '../core/input';
import objetos from '../../levels/objetos.json';
import { EventWatcher, type GameEvent } from './eventos';

describe('eventos de apresentação', () => {
  it('correr pela fase objetos gera ouro, pulo e pouso', () => {
    const sim = new Simulation(parseLevel(objetos as LevelData), { timeLeft: Infinity });
    const w = new EventWatcher();
    const all: GameEvent[] = [];
    w.observe(sim);
    for (let i = 0; i < 40; i++) {
      sim.step(INPUT_RIGHT);
      all.push(...w.observe(sim));
    }
    sim.step(INPUT_RIGHT | INPUT_JUMP);
    all.push(...w.observe(sim));
    for (let i = 0; i < 60; i++) {
      sim.step(INPUT_RIGHT);
      all.push(...w.observe(sim));
    }
    const tipos = new Set(all.map((e) => e.t));
    expect(tipos.has('ouro')).toBe(true);
    expect(tipos.has('pulo')).toBe(true);
    expect(tipos.has('pouso')).toBe(true);
  });

  it('a primeira observação de uma simulação nova não gera eventos', () => {
    const sim = new Simulation(parseLevel(objetos as LevelData));
    expect(new EventWatcher().observe(sim)).toEqual([]);
  });
});
