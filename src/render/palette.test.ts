import { describe, expect, it } from 'vitest';
import { contrast, PALETAS, type Palette } from './palette';

const TOKENS: (keyof Palette)[] = [
  'fundo', 'tile', 'tileSombra', 'ninja', 'faixa', 'ouro', 'perigo', 'drone', 'interruptor', 'saida', 'movel', 'texto',
];

describe('paletas', () => {
  for (const p of PALETAS) {
    describe(p.nome, () => {
      it('define os 12 tokens como #RRGGBB', () => {
        for (const t of TOKENS) expect(p[t], t).toMatch(/^#[0-9A-F]{6}$/i);
      });

      it('passa no teste de contraste', () => {
        // O ninja e o texto precisam ler muito bem; o que mata e o ouro, bem.
        expect(contrast(p.fundo, p.ninja)).toBeGreaterThanOrEqual(7);
        expect(contrast(p.fundo, p.texto)).toBeGreaterThanOrEqual(4.5);
        for (const t of ['perigo', 'ouro', 'interruptor', 'saida', 'drone'] as const) {
          expect(contrast(p.fundo, p[t]), t).toBeGreaterThanOrEqual(3);
        }
        // Tile se separa do fundo, e o perigo não se confunde com o ninja.
        expect(contrast(p.fundo, p.tile)).toBeGreaterThanOrEqual(1.5);
        expect(contrast(p.ninja, p.perigo)).toBeGreaterThanOrEqual(2);
      });
    });
  }
});
