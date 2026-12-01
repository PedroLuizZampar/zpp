import { describe, expect, it } from 'vitest';
import inimigos from '../../../levels/inimigos.json';
import laboratorio from '../../../levels/laboratorio.json';
import mostruario from '../../../levels/mostruario.json';
import objetos from '../../../levels/objetos.json';
import { packInput } from '../input';
import { parseLevel, type LevelData } from '../level';
import { Simulation } from '../sim';

/**
 * Testes de traço: cada arquivo em __tracos__ foi gerado pelo simulador de
 * referência (tools/tracos/gerar.py). Rodamos os mesmos inputs aqui e
 * exigimos a mesma trajetória, quadro a quadro.
 */
interface Traco {
  nome: string;
  fase: string;
  spawn: [number, number];
  inputs: number[];
  quadros: [number, number, number, number, number][];
  /** Posições (x, y) dos inimigos em cada quadro, na ordem de atualização. */
  inimigos?: number[][];
  /** Quadros extras depois da morte do ninja (sem input): só os inimigos. */
  inimigos_apos_morte?: number[][];
}

function posicoesDosInimigos(sim: Simulation): number[] {
  return sim.entities.filter((e) => TIPOS_INIMIGOS.has(e.type)).flatMap((e) => [e.x, e.y]);
}

function compararInimigos(quadro: string, esperado: number[], obtido: number[]): void {
  const k = obtido.findIndex((v, j) => Math.abs(v - esperado[j]!) > TOLERANCIA);
  if (obtido.length !== esperado.length || k >= 0) {
    throw new Error(`${quadro}: inimigos esperados ${esperado.join(', ')}; obtidos ${obtido.join(', ')}`);
  }
}

const TIPOS_INIMIGOS = new Set([14, 16, 20, 25, 26, 28]);

const FASES: Record<string, LevelData> = {
  inimigos: inimigos as LevelData,
  laboratorio: laboratorio as LevelData,
  mostruario: mostruario as LevelData,
  objetos: objetos as LevelData,
};

const TOLERANCIA = 0;

// Input do formato de referência (bit 0 pular, bit 1 direita, bit 2 esquerda) → o nosso.
function converter(ref: number): number {
  return packInput((ref & 4) !== 0, (ref & 2) !== 0, (ref & 1) !== 0);
}

const tracos = import.meta.glob<Traco>('./__tracos__/*.json', { eager: true, import: 'default' });

describe('fidelidade da física (traços de referência)', () => {
  it('há traços para testar', () => {
    expect(Object.keys(tracos).length).toBeGreaterThanOrEqual(10);
  });

  for (const [arquivo, traco] of Object.entries(tracos)) {
    it(traco.nome, () => {
      const fase = FASES[traco.fase];
      if (!fase) throw new Error(`fase desconhecida no traço ${arquivo}: ${traco.fase}`);
      const sim = new Simulation(parseLevel(fase), {
        spawn: { x: traco.spawn[0], y: traco.spawn[1] },
        timeLeft: Infinity,
      });
      traco.quadros.forEach(([x, y, vx, vy, estado], i) => {
        sim.step(converter(traco.inputs[i]!));
        const n = sim.ninja;
        const erro = Math.max(Math.abs(n.x - x), Math.abs(n.y - y), Math.abs(n.vx - vx), Math.abs(n.vy - vy));
        if (erro > TOLERANCIA || n.state !== estado) {
          throw new Error(
            `quadro ${i + 1}: esperado (${x}, ${y}) v(${vx}, ${vy}) estado ${estado}; ` +
              `obtido (${n.x}, ${n.y}) v(${n.vx}, ${n.vy}) estado ${n.state}`,
          );
        }
        const esperado = traco.inimigos?.[i];
        if (esperado) compararInimigos(`quadro ${i + 1}`, esperado, posicoesDosInimigos(sim));
      });
      traco.inimigos_apos_morte?.forEach((esperado, i) => {
        sim.step(0);
        compararInimigos(`quadro ${i + 1} após a morte`, esperado, posicoesDosInimigos(sim));
      });
    });
  }
});
