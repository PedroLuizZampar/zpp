import { CELL } from '../constants';
import type { EntityDef } from '../level';
import type { Ninja } from '../physics/ninja';
import { LinearSegment, sweepCircleVsPoint } from '../physics/segments';
import type { TileWorld } from '../physics/world';
import { WORLD_COLS, WORLD_ROWS } from '../physics/world';

/**
 * Objetos clássicos. A ordem de atualização segue o número de tipo (como no
 * formato original) e, dentro do tipo, a ordem em que foram criados. Isso faz
 * parte da fidelidade: não reordene.
 */
export const TYPE = {
  mina: 1,
  ouro: 2,
  saida: 3,
  interruptorSaida: 4,
  porta: 5,
  portaTrancada: 6,
  interruptorTrancada: 7,
  alcapao: 8,
  interruptorAlcapao: 9,
  launchPad: 10,
  plataforma: 11,
  bounceBlock: 17,
  toggleMina: 21,
  boostPad: 24,
} as const;

/** Os nomes usados no JSON de fase. */
export const TYPE_BY_NAME: Record<string, number> = {
  mina: TYPE.mina,
  ouro: TYPE.ouro,
  saida: TYPE.saida,
  porta: TYPE.porta,
  porta_trancada: TYPE.portaTrancada,
  alcapao: TYPE.alcapao,
  launch_pad: TYPE.launchPad,
  plataforma: TYPE.plataforma,
  bounce_block: TYPE.bounceBlock,
  toggle_mina: TYPE.toggleMina,
  boost_pad: TYPE.boostPad,
};

const DIAG = Math.sqrt(2) / 2;
/** Orientação 0–7 (de 45° em 45°, começando para a direita, sentido horário). */
export function orientationVector(o: number): [number, number] {
  const table: [number, number][] = [
    [1, 0], [DIAG, DIAG], [0, 1], [-DIAG, DIAG], [-1, 0], [-DIAG, -DIAG], [0, -1], [DIAG, -DIAG],
  ];
  const v = table[o];
  if (!v) throw new RangeError(`orientação inválida: ${o}`);
  return v;
}

export function overlapCircles(x1: number, y1: number, r1: number, x2: number, y2: number, r2: number): boolean {
  return Math.sqrt((x1 - x2) * (x1 - x2) + (y1 - y2) * (y1 - y2)) < r1 + r2;
}

/**
 * Se o ponto está dentro do quadrado (centro + meio lado), devolve a normal do
 * menor caminho para fora e as penetrações [nesse eixo, no outro].
 */
function penetrationSquareVsPoint(
  sx: number, sy: number, px: number, py: number, semi: number,
): { nx: number; ny: number; pen: number; other: number } | null {
  const dx = px - sx;
  const dy = py - sy;
  const penx = semi - Math.abs(dx);
  const peny = semi - Math.abs(dy);
  if (penx > 0 && peny > 0) {
    if (peny <= penx) return { nx: 0, ny: dy < 0 ? -1 : 1, pen: peny, other: penx };
    return { nx: dx < 0 ? -1 : 1, ny: 0, pen: penx, other: peny };
  }
  return null;
}

/** O que o núcleo da simulação oferece às entidades. */
export interface EntityHost {
  readonly ninja: Ninja;
  readonly world: TileWorld;
  readonly grid: EntityGrid;
  collectGold(): void;
}

export interface Depenetration {
  nx: number;
  ny: number;
  len: number;
}

export abstract class Entity {
  active = true;
  logical = false;
  physical = false;
  movable = false;
  thinkable = false;
  cell = 0;

  constructor(
    readonly type: number,
    public x: number,
    public y: number,
  ) {
    this.cell = cellOf(x, y);
  }

  move?(host: EntityHost): void;
  think?(host: EntityHost): void;
  physicalCollision?(host: EntityHost): Depenetration | null;
  /** Launch pad devolve o impulso; superfícies devolvem a normal da parede. */
  logicalCollision?(host: EntityHost): number | [number, number] | null;
}

function clamp(n: number, a: number, b: number): number {
  return n < a ? a : n > b ? b : n;
}

export function cellOf(x: number, y: number): number {
  const cx = clamp(Math.floor(x / CELL), 0, WORLD_COLS - 1);
  const cy = clamp(Math.floor(y / CELL), 0, WORLD_ROWS - 1);
  return cx * WORLD_ROWS + cy;
}

/** Grade solta: cada entidade fica na célula do seu centro. */
export class EntityGrid {
  private readonly cells: Entity[][] = Array.from({ length: WORLD_COLS * WORLD_ROWS }, () => []);

  add(e: Entity): void {
    this.cells[e.cell]!.push(e);
  }

  /** Atualiza a célula de uma entidade que se moveu. */
  moved(e: Entity): void {
    const c = cellOf(e.x, e.y);
    if (c === e.cell) return;
    const list = this.cells[e.cell]!;
    list.splice(list.indexOf(e), 1);
    e.cell = c;
    this.cells[c]!.push(e);
  }

  /** Entidades ativas nas 9 células em volta do ponto, coluna a coluna. */
  near(x: number, y: number): Entity[] {
    const cx = clamp(Math.floor(x / CELL), 0, WORLD_COLS - 1);
    const cy = clamp(Math.floor(y / CELL), 0, WORLD_ROWS - 1);
    const out: Entity[] = [];
    for (let i = Math.max(cx - 1, 0); i <= Math.min(cx + 1, WORLD_COLS - 1); i++) {
      for (let j = Math.max(cy - 1, 0); j <= Math.min(cy + 1, WORLD_ROWS - 1); j++) {
        for (const e of this.cells[i * WORLD_ROWS + j]!) if (e.active) out.push(e);
      }
    }
    return out;
  }
}

/** Mina (sempre armada) e toggle mine (arma depois que o ninja sai de cima). */
export class Mine extends Entity {
  static readonly RADII = [4, 3.5, 4.5];
  /** 0 armada, 1 desarmada, 2 armando. */
  state = 0;
  radius = 4;

  constructor(type: number, x: number, y: number, state: 0 | 1) {
    super(type, x, y);
    this.thinkable = true;
    this.logical = true;
    this.setState(state);
  }

  setState(s: number): void {
    this.state = s;
    this.radius = Mine.RADII[s]!;
  }

  override think(host: EntityHost): void {
    if (this.state === 0) return;
    const n = host.ninja;
    const touching = n.validTarget && overlapCircles(this.x, this.y, this.radius, n.x, n.y, n.radius);
    if (this.state === 2 && !touching) this.setState(n.state === 6 || n.state === 9 ? 1 : 0);
    else if (this.state === 1 && touching) this.setState(2);
  }

  override logicalCollision(host: EntityHost): null {
    const n = host.ninja;
    if (n.validTarget && this.state === 0 && overlapCircles(this.x, this.y, this.radius, n.x, n.y, n.radius)) {
      this.setState(1);
      n.kill('mina');
    }
    return null;
  }
}

export class Gold extends Entity {
  static readonly RADIUS = 6;
  constructor(x: number, y: number) {
    super(TYPE.ouro, x, y);
    this.logical = true;
  }

  override logicalCollision(host: EntityHost): null {
    const n = host.ninja;
    if (n.state !== 8 && overlapCircles(this.x, this.y, Gold.RADIUS, n.x, n.y, n.radius)) {
      host.collectGold();
      this.active = false;
    }
    return null;
  }
}

/** Porta de saída: só entra na grade (e passa a ser tocável) depois do interruptor. */
export class Exit extends Entity {
  static readonly RADIUS = 12;
  constructor(x: number, y: number) {
    super(TYPE.saida, x, y);
    this.logical = true;
  }

  override logicalCollision(host: EntityHost): null {
    const n = host.ninja;
    if (overlapCircles(this.x, this.y, Exit.RADIUS, n.x, n.y, n.radius)) {
      n.win();
      // Instante exato do toque dentro do quadro, para a pontuação.
      n.fractionalFrame = sweepCircleVsPoint(
        n.xOld, n.yOld, n.x - n.xOld, n.y - n.yOld, this.x, this.y, n.radius + Exit.RADIUS,
      );
    }
    return null;
  }
}

export class ExitSwitch extends Entity {
  static readonly RADIUS = 6;
  constructor(x: number, y: number, readonly exit: Exit) {
    super(TYPE.interruptorSaida, x, y);
    this.logical = true;
  }

  get collected(): boolean {
    return !this.active;
  }

  override logicalCollision(host: EntityHost): null {
    const n = host.ninja;
    if (overlapCircles(this.x, this.y, ExitSwitch.RADIUS, n.x, n.y, n.radius)) {
      this.active = false;
      host.grid.add(this.exit);
    }
    return null;
  }
}

/**
 * Base das portas. A porta é um segmento de colisão (não orientado) na grade de
 * tiles; a ENTIDADE fica na posição do interruptor (ou da própria porta, na comum).
 */
export abstract class DoorBase extends Entity {
  closed = true;
  readonly segment: LinearSegment;
  readonly vertical: boolean;
  /** Centro da porta (para desenhar). */
  readonly doorX: number;
  readonly doorY: number;

  constructor(type: number, x: number, y: number, orientation: number, swX: number, swY: number, world: TileWorld) {
    super(type, x, y);
    this.logical = true;
    this.doorX = x;
    this.doorY = y;
    this.vertical = orientation === 0 || orientation === 4;
    const [vx, vy] = orientationVector(orientation);
    const cx = clamp(Math.floor((x - 12 * vx) / CELL), 0, WORLD_COLS - 1);
    const cy = clamp(Math.floor((y - 12 * vy) / CELL), 0, WORLD_ROWS - 1);
    this.segment = this.vertical
      ? new LinearSegment(x, y - 12, x, y + 12, false)
      : new LinearSegment(x - 12, y, x + 12, y, false);
    world.addSegment(cx, cy, this.segment);
    this.x = swX;
    this.y = swY;
    this.cell = cellOf(swX, swY);
  }

  setClosed(closed: boolean): void {
    this.closed = closed;
    this.segment.active = closed;
  }
}

/** Abre quando o ninja encosta e fecha sozinha 5 quadros depois do último toque. */
export class RegularDoor extends DoorBase {
  static readonly RADIUS = 10;
  private openTimer = 0;

  constructor(x: number, y: number, orientation: number, world: TileWorld) {
    super(TYPE.porta, x, y, orientation, x, y, world);
    this.thinkable = true;
  }

  override think(): void {
    if (!this.closed) {
      this.openTimer++;
      if (this.openTimer > 5) this.setClosed(true);
    }
  }

  override logicalCollision(host: EntityHost): null {
    const n = host.ninja;
    if (overlapCircles(this.x, this.y, RegularDoor.RADIUS, n.x, n.y, n.radius)) {
      this.setClosed(false);
      this.openTimer = 0;
    }
    return null;
  }
}

/** Porta trancada (abre de vez) e alçapão (fecha de vez), pelo interruptor. */
export class SwitchDoor extends DoorBase {
  static readonly RADIUS = 5;
  constructor(type: number, x: number, y: number, orientation: number, swX: number, swY: number, world: TileWorld) {
    super(type, x, y, orientation, swX, swY, world);
    if (type === TYPE.alcapao) this.setClosed(false);
  }

  get trap(): boolean {
    return this.type === TYPE.alcapao;
  }

  override logicalCollision(host: EntityHost): null {
    const n = host.ninja;
    if (overlapCircles(this.x, this.y, SwitchDoor.RADIUS, n.x, n.y, n.radius)) {
      this.setClosed(this.trap);
      this.active = false;
    }
    return null;
  }
}

/** Arremessa o ninja na direção da face (só pelo lado de cima do semicírculo). */
export class LaunchPad extends Entity {
  static readonly RADIUS = 6;
  static readonly BOOST = 36 / 7;
  readonly nx: number;
  readonly ny: number;

  constructor(x: number, y: number, readonly orientation: number) {
    super(TYPE.launchPad, x, y);
    this.logical = true;
    [this.nx, this.ny] = orientationVector(orientation);
  }

  override logicalCollision(host: EntityHost): [number, number] | null {
    const n = host.ninja;
    if (!n.validTarget || !overlapCircles(this.x, this.y, LaunchPad.RADIUS, n.x, n.y, n.radius)) return null;
    const side = (this.x - (n.x - n.radius * this.nx)) * this.nx + (this.y - (n.y - n.radius * this.ny)) * this.ny;
    if (side < -0.1) return null;
    const yScale = this.ny < 0 ? 1 - this.ny : 1;
    return [this.nx * LaunchPad.BOOST, this.ny * LaunchPad.BOOST * yScale];
  }
}

/** Plataforma de mão única: sólida só pelo lado da normal. */
export class OneWayPlatform extends Entity {
  static readonly SEMI_SIDE = 12;
  readonly nx: number;
  readonly ny: number;

  constructor(x: number, y: number, readonly orientation: number) {
    super(TYPE.plataforma, x, y);
    this.logical = true;
    this.physical = true;
    [this.nx, this.ny] = orientationVector(orientation);
  }

  private depenetration(n: Ninja): Depenetration | null {
    const dx = n.x - this.x;
    const dy = n.y - this.y;
    const lateral = dy * this.nx - dx * this.ny;
    const direction = (n.vy * this.nx - n.vx * this.ny) * lateral;
    // Mais larga quando o ninja vai em direção ao centro.
    const radiusScale = direction < 0 ? 0.9 : 0.51;
    if (Math.abs(lateral) < radiusScale * n.radius + OneWayPlatform.SEMI_SIDE) {
      const normalDist = dx * this.nx + dy * this.ny;
      if (normalDist > 0 && normalDist <= n.radius) {
        if (n.vx * this.nx + n.vy * this.ny <= 0) {
          const normalDistOld = (n.xOld - this.x) * this.nx + (n.yOld - this.y) * this.ny;
          if (n.radius - normalDistOld <= 1.1) return { nx: this.nx, ny: this.ny, len: n.radius - normalDist };
        }
      }
    }
    return null;
  }

  override physicalCollision(host: EntityHost): Depenetration | null {
    return this.depenetration(host.ninja);
  }

  override logicalCollision(host: EntityHost): number | null {
    if (this.depenetration(host.ninja) && Math.abs(this.nx) === 1) return this.nx;
    return null;
  }
}

/** Bloco em mola: absorve 80% da colisão e devolve ao ninja. */
export class BounceBlock extends Entity {
  static readonly SEMI_SIDE = 9;
  static readonly STIFFNESS = 0.02222222222222222;
  static readonly DAMPENING = 0.98;
  static readonly STRENGTH = 0.2;
  vx = 0;
  vy = 0;
  readonly ox: number;
  readonly oy: number;

  constructor(x: number, y: number) {
    super(TYPE.bounceBlock, x, y);
    this.physical = true;
    this.logical = true;
    this.movable = true;
    this.ox = x;
    this.oy = y;
  }

  override move(host: EntityHost): void {
    this.vx *= BounceBlock.DAMPENING;
    this.vy *= BounceBlock.DAMPENING;
    this.x += this.vx;
    this.y += this.vy;
    const fx = BounceBlock.STIFFNESS * (this.ox - this.x);
    const fy = BounceBlock.STIFFNESS * (this.oy - this.y);
    this.x += fx;
    this.y += fy;
    this.vx += fx;
    this.vy += fy;
    host.grid.moved(this);
  }

  override physicalCollision(host: EntityHost): Depenetration | null {
    const n = host.ninja;
    const d = penetrationSquareVsPoint(this.x, this.y, n.x, n.y, BounceBlock.SEMI_SIDE + n.radius);
    if (!d) return null;
    const k = 1 - BounceBlock.STRENGTH;
    this.x -= d.nx * d.pen * k;
    this.y -= d.ny * d.pen * k;
    this.vx -= d.nx * d.pen * k;
    this.vy -= d.ny * d.pen * k;
    return { nx: d.nx, ny: d.ny, len: d.pen * BounceBlock.STRENGTH };
  }

  override logicalCollision(host: EntityHost): number | null {
    const n = host.ninja;
    const d = penetrationSquareVsPoint(this.x, this.y, n.x, n.y, BounceBlock.SEMI_SIDE + n.radius + 0.1);
    return d ? d.nx : null;
  }
}

/** Ao entrar, soma 2 ao módulo da velocidade, na direção atual. */
export class BoostPad extends Entity {
  static readonly RADIUS = 6;
  private touching = false;

  constructor(x: number, y: number) {
    super(TYPE.boostPad, x, y);
    this.movable = true;
  }

  override move(host: EntityHost): void {
    const n = host.ninja;
    if (!n.validTarget) {
      this.touching = false;
      return;
    }
    if (overlapCircles(this.x, this.y, BoostPad.RADIUS, n.x, n.y, n.radius)) {
      if (!this.touching) {
        const speed = Math.sqrt(n.vx * n.vx + n.vy * n.vy);
        if (speed > 0) {
          const bx = (2 * n.vx) / speed;
          const by = (2 * n.vy) / speed;
          n.vx += bx;
          n.vy += by;
        }
        this.touching = true;
      }
    } else {
      this.touching = false;
    }
  }
}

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
  const add = (e: Entity, inGrid = true) => {
    all.push(e);
    if (inGrid) grid.add(e);
  };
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
      default:
        // Entidades de conteúdo novo entram em fases futuras; por ora, ignoradas.
        break;
    }
  }
  // Ordem de atualização: por tipo, e por criação dentro do tipo.
  return all.map((e, i) => [e, i] as const).sort((a, b) => a[0].type - b[0].type || a[1] - b[1]).map(([e]) => e);
}
