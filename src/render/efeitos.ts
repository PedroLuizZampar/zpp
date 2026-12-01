import type { GameEvent } from '../app/eventos';
import { Thwump } from '../core/entities/enemies';
import { ExitSwitch, type Entity } from '../core/entities/entities';
import type { Simulation } from '../core/sim';
import { NinjaAnimator, type Point } from './ninjaAnim';
import { Particles } from './particulas';

/**
 * Tudo o que é só apresentação e tem memória entre quadros: animação do
 * ninja, partículas, portas de saída abrindo, thwumps piscando, rastro.
 * Avança uma vez por passo simulado; recomeça quando a simulação recomeça.
 */
export class Efeitos {
  readonly ninja = new NinjaAnimator();
  readonly particles = new Particles();
  /** Quadro em que cada saída abriu (para a animação das duas folhas). */
  readonly exitOpenedAt = new Map<Entity, number>();
  /** Quadro em que cada thwump avançou (o olho pisca). */
  readonly thwumpAt = new Map<Entity, number>();
  /** Trajeto desta tentativa (opcional, para treinar rotas). */
  readonly trail: Point[] = [];
  /** Rastro da tentativa anterior, que fica visível na seguinte. */
  lastTrail: Point[] = [];
  deathAt = -1;
  shake = 0;

  constructor(readonly sim: Simulation) {}

  step(events: readonly GameEvent[]): void {
    const sim = this.sim;
    const n = sim.ninja;
    this.ninja.step(n, sim.frame, sim.world);
    if (n.alive && sim.frame % 2 === 0) this.trail.push([n.x, n.y]);
    this.particles.step();
    if (this.shake > 0) this.shake = Math.max(0, this.shake - 0.6);

    for (const e of events) {
      switch (e.t) {
        case 'ouro':
          this.particles.burst(e.x, e.y, 10, { cor: 'ouro', speed: 2.2, size: 3, life: 24, tri: false, gravity: 0.05, up: 0.6 });
          break;
        case 'interruptor': {
          this.particles.burst(e.x, e.y, 8, { cor: e.saida ? 'saida' : 'interruptor', speed: 1.8, size: 2.5, life: 18 });
          if (e.saida) {
            const sw = sim.entities.find((s) => s instanceof ExitSwitch && s.x === e.x && s.y === e.y);
            if (sw instanceof ExitSwitch) this.exitOpenedAt.set(sw.exit, sim.frame);
          }
          break;
        }
        case 'pouso':
          if (e.forca > 2.2) {
            this.particles.burst(e.x, e.y, Math.min(10, Math.round(e.forca * 2)), {
              cor: 'tile', speed: 0.6 + e.forca * 0.35, size: 2, life: 16, tri: true, gravity: 0.1, spread: Math.PI * 0.9,
            });
          }
          break;
        case 'thwump':
          for (const t of sim.entities) if (t instanceof Thwump && t.x === e.x && t.y === e.y) this.thwumpAt.set(t, sim.frame);
          break;
        case 'morte': {
          this.deathAt = sim.frame;
          const mina = e.mina ? ([e.mina.x, e.mina.y] as Point) : undefined;
          this.ninja.die(mina);
          if (mina) {
            this.particles.burst(mina[0], mina[1], 18, { cor: 'perigo', speed: 4, size: 3.5, life: 30, gravity: 0.06 });
            this.particles.burst(mina[0], mina[1], 8, { cor: 'faixa', speed: 2.5, size: 2.5, life: 22 });
            this.shake = 5;
          } else if (e.causa === 'impacto' || e.causa === 'esmagamento') {
            this.particles.burst(e.x, e.y + 6, 8, { cor: 'perigo', speed: 1.6, size: 2.5, life: 20, tri: true, spread: Math.PI });
            this.shake = 2.5;
          } else {
            this.particles.burst(e.x, e.y, 10, { cor: 'perigo', speed: 2, size: 2.5, life: 22 });
            this.shake = 2;
          }
          break;
        }
        case 'vitoria':
          // Escolhe uma das 6 dancinhas, sem precisar de aleatoriedade.
          this.ninja.dance = sim.frame % 6;
          this.particles.burst(n.x, n.y, 14, { cor: 'saida', speed: 2.4, size: 3, life: 30, gravity: 0.04, up: 1 });
          break;
        default:
          break;
      }
    }
  }
}
