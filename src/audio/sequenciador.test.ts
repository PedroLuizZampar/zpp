import { describe, expect, it } from 'vitest';
import { intensidade, midiHz, notasNoPasso, stepSeconds, TRILHA } from './sequenciador';

describe('sequenciador', () => {
  it('pad e baixo tocam no primeiro passo mesmo calmo', () => {
    const vozes = notasNoPasso(TRILHA, 0, 0).map((n) => n.voz);
    expect(vozes).toContain('pad');
    expect(vozes).toContain('baixo');
    expect(vozes).not.toContain('bumbo');
  });

  it('camadas entram conforme a intensidade sobe', () => {
    const contar = (k: number) =>
      Array.from({ length: TRILHA.passos * 4 }, (_, p) => notasNoPasso(TRILHA, p, k).length).reduce((a, b) => a + b);
    expect(contar(0)).toBeLessThan(contar(0.5));
    expect(contar(0.5)).toBeLessThan(contar(1));
  });

  it('o acorde muda a cada compasso', () => {
    const baixo = (c: number) => notasNoPasso(TRILHA, c * TRILHA.passos, 0).find((n) => n.voz === 'baixo')!.midi;
    expect(baixo(0)).not.toBe(baixo(1));
    expect(baixo(4)).toBe(baixo(0));
  });

  it('intensidade: 0 com tempo de sobra, 1 no fim', () => {
    expect(intensidade(90)).toBe(0);
    expect(intensidade(Infinity)).toBe(0);
    expect(intensidade(0)).toBe(1);
    expect(intensidade(30)).toBeGreaterThan(0);
  });

  it('afinação e andamento', () => {
    expect(midiHz(69)).toBe(440);
    expect(stepSeconds(TRILHA)).toBeCloseTo(0.15);
  });
});
