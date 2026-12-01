import { enemyProximity, type GameEvent } from '../app/eventos';
import { NinjaState } from '../core/physics/ninja';
import type { Simulation } from '../core/sim';
import type { Efeitos } from '../render/efeitos';
import type { Motor } from './motor';

/** Liga os eventos e o estado de cada passo aos sons. */
export function tocarEventos(m: Motor, events: readonly GameEvent[], sim: Simulation, fx: Efeitos): void {
  if (!m.ready) return;
  const n = sim.ninja;
  if (fx.ninja.footstep) m.burst(0.04, 900 + Math.abs(n.vx) * 200, { vol: 0.12, type: 'bandpass', q: 2 });

  for (const e of events) {
    switch (e.t) {
      case 'pulo':
        m.tone(e.parede ? 300 : 240, 0.09, { type: 'square', vol: 0.07, to: e.parede ? 640 : 520 });
        break;
      case 'pouso':
        if (e.forca > 1) m.burst(0.07, 300 + e.forca * 120, { vol: Math.min(0.35, 0.06 * e.forca) });
        break;
      case 'ouro': {
        // Dois tons ascendentes.
        m.tone(1046.5, 0.08, { type: 'triangle', vol: 0.14 });
        m.tone(1568, 0.12, { type: 'triangle', vol: 0.14, at: nowPlus(m, 0.06) });
        break;
      }
      case 'interruptor':
        m.tone(e.saida ? 523 : 659, 0.06, { type: 'square', vol: 0.09 });
        m.tone(e.saida ? 784 : 880, 0.1, { type: 'square', vol: 0.09, at: nowPlus(m, 0.05) });
        break;
      case 'porta':
        m.burst(0.12, e.aberta ? 1400 : 700, { vol: 0.16, type: 'bandpass', q: 3, to: e.aberta ? 2600 : 300 });
        break;
      case 'mina_armando':
        m.tone(1800, 0.04, { type: 'square', vol: 0.05 });
        break;
      case 'thwump':
        // Clique seco de quem vai avançar.
        m.burst(0.03, 3000, { vol: 0.2, type: 'highpass' });
        m.tone(180, 0.12, { type: 'square', vol: 0.08, to: 90 });
        break;
      case 'shove':
        m.tone(200, 0.15, { type: 'sawtooth', vol: 0.08, to: 600 });
        break;
      case 'floorguard':
        m.tone(500, 0.2, { type: 'sawtooth', vol: 0.06, to: 900 });
        break;
      case 'morte':
        if (e.mina) {
          m.burst(0.6, 2000, { vol: 0.5, to: 120 });
          m.tone(90, 0.4, { type: 'sine', vol: 0.4, to: 35 });
        } else {
          m.burst(0.18, 900, { vol: 0.3, to: 200 });
          m.tone(220, 0.25, { type: 'square', vol: 0.08, to: 70 });
        }
        break;
      case 'vitoria':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => m.tone(f, 0.14, { type: 'triangle', vol: 0.12, at: nowPlus(m, i * 0.08) }));
        break;
    }
  }

  // Ragdoll batendo no chão.
  const rd = fx.ninja.ragdoll;
  if (rd && rd.hit > 0.8) m.burst(0.05, 250 + rd.hit * 150, { vol: Math.min(0.25, rd.hit * 0.08) });

  // Sons contínuos: parede, drones e death balls pela distância.
  const p = enemyProximity(sim);
  const near = (d: number) => (Number.isFinite(d) ? Math.max(0, 1 - d / 320) : 0);
  const sliding = n.state === NinjaState.DeslizandoParede ? Math.min(1, Math.abs(n.vy) / 2) : 0;
  // O zumbido sobe de tom quando um drone chega perto.
  m.setLoops({ wall: sliding, drone: near(p.drone), droneSpeed: near(p.drone), ball: near(p.bola) });
}

function nowPlus(m: Motor, dt: number): number {
  return m.now + dt;
}
