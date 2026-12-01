import { DeathBall, Drone, Floorguard, ShoveThwump, Thwump } from '../core/entities/enemies';
import { DoorBase, ExitSwitch, Gold, Mine, SwitchDoor } from '../core/entities/entities';
import { NinjaState, type DeathCause } from '../core/physics/ninja';
import type { Simulation } from '../core/sim';

/**
 * Eventos de apresentação (som, partículas, animação), deduzidos comparando o
 * estado antes e depois de cada passo. O núcleo da simulação não sabe que
 * eles existem.
 */
export type GameEvent =
  | { t: 'ouro'; x: number; y: number }
  | { t: 'interruptor'; x: number; y: number; saida: boolean }
  | { t: 'porta'; x: number; y: number; aberta: boolean }
  | { t: 'mina_armando'; x: number; y: number }
  | { t: 'pulo'; parede: boolean }
  | { t: 'pouso'; forca: number; x: number; y: number }
  | { t: 'morte'; causa: DeathCause; x: number; y: number; vx: number; vy: number; mina?: { x: number; y: number } }
  | { t: 'vitoria' }
  | { t: 'thwump'; x: number; y: number }
  | { t: 'shove'; x: number; y: number }
  | { t: 'floorguard'; x: number; y: number };

interface Snapshot {
  state: NinjaState;
  airborne: boolean;
  vy: number;
  gold: boolean[];
  switches: boolean[];
  doors: boolean[];
  mines: number[];
  thwumps: number[];
  shoves: number[];
  guards: number[];
}

function snapshot(sim: Simulation): Snapshot {
  const of = <T>(cls: abstract new (...a: never[]) => T) => sim.entities.filter((e): e is T & typeof e => e instanceof cls);
  return {
    state: sim.ninja.state,
    airborne: sim.ninja.airborne,
    vy: sim.ninja.vy,
    gold: of(Gold).map((g) => g.active),
    switches: sim.entities.filter((e) => e instanceof ExitSwitch || e instanceof SwitchDoor).map((e) => e.active),
    doors: of(DoorBase).map((d) => d.closed),
    mines: of(Mine).map((m) => m.state),
    thwumps: of(Thwump).map((t) => t.state),
    shoves: of(ShoveThwump).map((t) => t.state),
    guards: of(Floorguard).map((f) => f.state),
  };
}

export class EventWatcher {
  private prev: Snapshot | null = null;
  private sim: Simulation | null = null;

  /** Chamar uma vez depois de cada passo. Devolve o que mudou nesse passo. */
  observe(sim: Simulation): GameEvent[] {
    const now = snapshot(sim);
    const before = this.sim === sim ? this.prev : null;
    this.sim = sim;
    this.prev = now;
    if (!before) return [];

    const out: GameEvent[] = [];
    const n = sim.ninja;
    const golds = sim.entities.filter((e) => e instanceof Gold);
    now.gold.forEach((a, i) => {
      if (before.gold[i] && !a) out.push({ t: 'ouro', x: golds[i]!.x, y: golds[i]!.y });
    });
    const sws = sim.entities.filter((e) => e instanceof ExitSwitch || e instanceof SwitchDoor);
    now.switches.forEach((a, i) => {
      const e = sws[i]!;
      if (before.switches[i] && !a) {
        out.push({ t: 'interruptor', x: e.x, y: e.y, saida: e instanceof ExitSwitch });
      }
    });
    const doors = sim.entities.filter((e) => e instanceof DoorBase);
    now.doors.forEach((c, i) => {
      if (before.doors[i] !== c) out.push({ t: 'porta', x: doors[i]!.doorX, y: doors[i]!.doorY, aberta: !c });
    });
    const mines = sim.entities.filter((e) => e instanceof Mine);
    now.mines.forEach((s, i) => {
      if (s === 2 && before.mines[i] !== 2) out.push({ t: 'mina_armando', x: mines[i]!.x, y: mines[i]!.y });
    });
    const thw = sim.entities.filter((e) => e instanceof Thwump);
    now.thwumps.forEach((s, i) => {
      if (s === 1 && before.thwumps[i] !== 1) out.push({ t: 'thwump', x: thw[i]!.x, y: thw[i]!.y });
    });
    const sh = sim.entities.filter((e) => e instanceof ShoveThwump);
    now.shoves.forEach((s, i) => {
      if (s === 2 && before.shoves[i] !== 2) out.push({ t: 'shove', x: sh[i]!.x, y: sh[i]!.y });
    });
    const fg = sim.entities.filter((e) => e instanceof Floorguard);
    now.guards.forEach((s, i) => {
      if (s !== 0 && before.guards[i] === 0) out.push({ t: 'floorguard', x: fg[i]!.x, y: fg[i]!.y });
    });

    if (now.state === NinjaState.Pulando && before.state !== NinjaState.Pulando) {
      out.push({ t: 'pulo', parede: before.state === NinjaState.DeslizandoParede || n.wallNormal * n.vx > 0 });
    }
    if (before.airborne && !now.airborne && n.alive) {
      out.push({ t: 'pouso', forca: Math.max(0, before.vy), x: n.x, y: n.y + 10 });
    }
    const dying = (s: NinjaState) => s === NinjaState.Morrendo || s === NinjaState.Morto;
    if (dying(now.state) && !dying(before.state)) {
      const causa = n.deathCause ?? 'impacto';
      let mina: { x: number; y: number } | undefined;
      if (causa === 'mina') {
        // A mina que explodiu é a armada mais próxima.
        let best = Infinity;
        for (const m of mines) {
          const d = (m.x - n.x) ** 2 + (m.y - n.y) ** 2;
          if (m.state === 0 && d < best) {
            best = d;
            mina = { x: m.x, y: m.y };
          }
        }
      }
      out.push({ t: 'morte', causa, x: n.x, y: n.y, vx: n.vx, vy: n.vy, mina });
    }
    if (now.state === NinjaState.Comemorando && before.state !== NinjaState.Comemorando) out.push({ t: 'vitoria' });
    return out;
  }
}

/** Distância do ninja ao inimigo mais próximo de cada tipo (para os sons contínuos). */
export function enemyProximity(sim: Simulation): { drone: number; bola: number; drones: number } {
  let drone = Infinity;
  let bola = Infinity;
  let drones = 0;
  const n = sim.ninja;
  for (const e of sim.entities) {
    const d = Math.hypot(e.x - n.x, e.y - n.y);
    if (e instanceof Drone) {
      drone = Math.min(drone, d);
      drones++;
    } else if (e instanceof DeathBall) bola = Math.min(bola, d);
  }
  return { drone, bola, drones };
}
