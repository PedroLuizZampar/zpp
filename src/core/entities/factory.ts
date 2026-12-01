import type { EntityDef } from '../level';
import type { TileWorld } from '../physics/world';
import { DeathBall, Drone, Floorguard, ShoveThwump, Thwump } from './enemies';
import {
  BoostPad, BounceBlock, Exit, ExitSwitch, Gold, LaunchPad, Mine, OneWayPlatform, RegularDoor, SwitchDoor,
  TYPE, TYPE_BY_NAME, type Entity, type EntityGrid,
} from './entities';

/**
 * Cria as entidades de uma fase, na ordem canônica: a do JSON, com todas as
 * saídas agrupadas na posição da primeira (assim o formato original as lê).
 */
export function canonicalOrder(defs: readonly EntityDef[]): EntityDef[] {
  const exits = defs.filter((d) => d.t === 'saida');
  const out: EntityDef[] = [];
  let exitsPlaced = false;
  for (const d of defs) {
    if (d.t === 'saida') {
      if (!exitsPlaced) out.push(...exits);
      exitsPlaced = true;
    } else {
      out.push(d);
    }
  }
  return out;
}

const UNIT = 6;

export function createEntities(defs: readonly EntityDef[], world: TileWorld, grid: EntityGrid): Entity[] {
  const all: Entity[] = [];
  const counts = new Map<number, number>();
  const add = (e: Entity, inGrid = true) => {
    e.index = counts.get(e.type) ?? 0;
    counts.set(e.type, e.index + 1);
    all.push(e);
    if (inGrid) grid.add(e);
  };
  const mode = (d: EntityDef) => (typeof d.modo === 'number' ? d.modo : 0);
  for (const d of canonicalOrder(defs)) {
    const x = d.x * UNIT;
    const y = d.y * UNIT;
    const orient = typeof d.orient === 'number' ? d.orient : 0;
    const sw = d.interruptor as { x: number; y: number } | undefined;
    switch (d.t) {
      case 'ninja':
        break;
      case 'mina': add(new Mine(TYPE.mina, x, y, 0)); break;
      case 'toggle_mina': add(new Mine(TYPE.toggleMina, x, y, 1)); break;
      case 'ouro': add(new Gold(x, y)); break;
      case 'saida': {
        if (!sw) throw new Error('saída sem interruptor');
        const exit = new Exit(x, y);
        add(exit, false);
        add(new ExitSwitch(sw.x * UNIT, sw.y * UNIT, exit));
        break;
      }
      case 'porta': add(new RegularDoor(x, y, orient, world)); break;
      case 'porta_trancada':
      case 'alcapao': {
        if (!sw) throw new Error(`${d.t} sem interruptor`);
        add(new SwitchDoor(TYPE_BY_NAME[d.t]!, x, y, orient, sw.x * UNIT, sw.y * UNIT, world));
        break;
      }
      case 'launch_pad': add(new LaunchPad(x, y, orient)); break;
      case 'plataforma': add(new OneWayPlatform(x, y, orient)); break;
      case 'bounce_block': add(new BounceBlock(x, y)); break;
      case 'boost_pad': add(new BoostPad(x, y)); break;
      case 'zap_drone': add(new Drone(TYPE.zapDrone, x, y, orient, mode(d))); break;
      case 'mini_drone': add(new Drone(TYPE.miniDrone, x, y, orient, mode(d))); break;
      case 'floorguard': add(new Floorguard(x, y)); break;
      case 'thwump': add(new Thwump(x, y, orient)); break;
      case 'shove_thwump': add(new ShoveThwump(x, y)); break;
      case 'death_ball': add(new DeathBall(x, y)); break;
      default:
        // Entidades de conteúdo novo entram em fases futuras; por ora, ignoradas.
        break;
    }
  }
  // Ordem de atualização: por tipo, e por criação dentro do tipo.
  return all.map((e, i) => [e, i] as const).sort((a, b) => a[0].type - b[0].type || a[1] - b[1]).map(([e]) => e);
}
