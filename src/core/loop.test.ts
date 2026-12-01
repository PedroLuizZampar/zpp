import { describe, expect, it } from 'vitest';
import { STEP_MS } from './constants';
import { FixedStep } from './loop';

describe('FixedStep', () => {
  it('dá 60 passos por segundo em qualquer taxa de tela', () => {
    for (const hz of [30, 60, 75, 120, 144, 240]) {
      const loop = new FixedStep();
      let steps = 0;
      for (let i = 0; i < hz; i++) steps += loop.advance(1000 / hz);
      expect(Math.abs(steps - 60)).toBeLessThanOrEqual(1);
    }
  });

  it('guarda a sobra e expõe a fração para interpolar', () => {
    const loop = new FixedStep();
    expect(loop.advance(STEP_MS * 1.5)).toBe(1);
    expect(loop.alpha).toBeCloseTo(0.5);
    expect(loop.advance(STEP_MS * 0.5)).toBe(1);
  });

  it('limita os passos depois de uma pausa longa', () => {
    const loop = new FixedStep(5);
    expect(loop.advance(10_000)).toBe(5);
    expect(loop.alpha).toBe(0);
  });

  it('ignora tempo negativo', () => {
    expect(new FixedStep().advance(-100)).toBe(0);
  });
});
