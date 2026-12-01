import { CELL } from '../constants';
import {
  Entity, overlapCircleVsSegment, overlapCircles, penetrationSquareVsPoint, TYPE,
  type Depenetration, type EntityHost,
} from './entities';

/**
 * Inimigos clássicos. Mesmas regras de fidelidade dos objetos: a ordem das
 * operações e os números vêm do simulador de referência.
 */
const HALF = CELL / 2;
const floor12 = (v: number) => Math.floor(v / HALF);

/** Direções da grade: 0 direita, 1 baixo, 2 esquerda, 3 cima. */
const DIR_VEC: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
/**
 * Preferência de virada por modo de patrulha, em relação à direção atual
 * (0 seguir, 1 virar à direita, 2 voltar, 3 virar à esquerda).
 * Modos: 0 seguir parede horário, 1 seguir parede anti-horário, 2 vagar horário, 3 vagar anti-horário.
 */
const DIR_LIST: number[][] = [[1, 0, 3, 2], [3, 0, 1, 2], [0, 1, 3, 2], [0, 3, 1, 2]];

/** Zap drone (célula a célula, 24 px) e mini drone (meia célula, 12 px). */
export class Drone extends Entity {
  readonly radius: number;
  readonly gridWidth: number;
  readonly speed: number;
  dir: number;
  targetX: number;
  targetY: number;

  constructor(type: number, x: number, y: number, orientation: number, readonly mode: number) {
    super(type, x, y);
    this.movable = true;
    this.logical = true;
    const mini = type === TYPE.miniDrone;
    this.radius = mini ? 4 : 7.5;
    this.gridWidth = mini ? 12 : 24;
    this.speed = mini ? 1.3 : 8 / 7;
    this.dir = Math.floor(orientation / 2);
    this.targetX = x;
    this.targetY = y;
  }

  override move(host: EntityHost): void {
    const [vx, vy] = DIR_VEC[this.dir]!;
    const sx = this.speed * vx;
    const sy = this.speed * vy;
    const dx = this.targetX - this.x;
    const dy = this.targetY - this.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    // Chegou (ou passou) do centro da célula: escolhe a próxima.
    if (dist < 0.000001 || dx * (this.targetX - (this.x + sx)) + dy * (this.targetY - (this.y + sy)) < 0) {
      this.x = this.targetX;
      this.y = this.targetY;
      if (this.chooseNext(host)) {
        const disp = this.speed - dist;
        const [nx, ny] = DIR_VEC[this.dir]!;
        this.x += disp * nx;
        this.y += disp * ny;
      }
    } else {
      this.x += sx;
      this.y += sy;
      host.grid.moved(this);
    }
  }

  private chooseNext(host: EntityHost): boolean {
    for (let i = 0; i < 4; i++) {
      const d = (this.dir + DIR_LIST[this.mode]![i]!) % 4;
      if (this.tryDirection(host, d)) {
        this.dir = d;
        return true;
      }
    }
    return false;
  }

  private tryDirection(host: EntityHost, d: number): boolean {
    const [xd, yd] = DIR_VEC[d]!;
    const tx = this.x + this.gridWidth * xd;
    const ty = this.y + this.gridWidth * yd;
    const w = host.world;
    if (!yd) {
      let cx = floor12(this.x + xd * this.radius);
      const cxTarget = floor12(tx + xd * this.radius);
      const cy1 = floor12(this.y - this.radius);
      const cy2 = floor12(this.y + this.radius);
      while (cx !== cxTarget) {
        if (!w.isEmptyColumn(cx, cy1, cy2, xd)) return false;
        cx += xd;
      }
    } else {
      let cy = floor12(this.y + yd * this.radius);
      const cyTarget = floor12(ty + yd * this.radius);
      const cx1 = floor12(this.x - this.radius);
      const cx2 = floor12(this.x + this.radius);
      while (cy !== cyTarget) {
        if (!w.isEmptyRow(cx1, cx2, cy, yd)) return false;
        cy += yd;
      }
    }
    this.targetX = tx;
    this.targetY = ty;
    return true;
  }

  override logicalCollision(host: EntityHost): null {
    const n = host.ninja;
    if (n.validTarget && overlapCircles(this.x, this.y, this.radius, n.x, n.y, n.radius)) n.kill('inimigo');
    return null;
  }
}

/** Parado até o ninja ficar na mesma altura sem parede no meio; então corre pelo chão. */
export class Floorguard extends Entity {
  static readonly RADIUS = 6;
  static readonly SPEED = 3.428571428571428; // 24/7
  /** 0 parado, -1 correndo para a esquerda, 1 para a direita. */
  state = 0;

  constructor(x: number, y: number) {
    super(TYPE.floorguard, x, y);
    this.movable = true;
    this.thinkable = true;
    this.logical = true;
  }

  override think(host: EntityHost): void {
    const n = host.ninja;
    if (this.state || !n.validTarget) return;
    const r = Floorguard.RADIUS;
    if (!(this.y + r - 24 <= n.y && n.y <= this.y + r)) return;
    const nx = floor12(n.x);
    let gx = floor12(this.x);
    const gy = floor12(this.y);
    let direction = 0;
    if (n.x < this.x) direction = -1;
    if (n.x > this.x) direction = 1;
    while (nx !== gx) {
      if (!host.world.isEmptyColumn(gx, gy, gy, direction)) return;
      gx += direction;
    }
    this.state = direction;
  }

  override move(host: EntityHost): void {
    if (this.state === 0) return;
    const r = Floorguard.RADIUS;
    let xNew = this.x + this.state * Floorguard.SPEED;
    let cx = floor12(this.x + this.state * r);
    const cxNew = floor12(xNew + this.state * r);
    if (cx !== cxNew) {
      const cy = floor12(this.y);
      // Para na parede ou na borda do chão.
      if (!host.world.isEmptyColumn(cx, cy, cy, this.state) || host.world.tileHorEdge(cxNew, cy + 1) !== 2) {
        if (this.state === 1) cx += 1;
        xNew = HALF * cx - (r + 0.01) * this.state;
        this.state = 0;
      }
    }
    this.x = xNew;
    host.grid.moved(this);
  }

  override logicalCollision(host: EntityHost): null {
    const n = host.ninja;
    if (n.validTarget && overlapCircles(this.x, this.y, Floorguard.RADIUS, n.x, n.y, n.radius)) n.kill('inimigo');
    return null;
  }
}

/** Bloco que avança quando o ninja entra na sua linha; a face de ataque é letal. */
export class Thwump extends Entity {
  static readonly SEMI_SIDE = 9;
  static readonly FORWARD = 20 / 7;
  static readonly BACKWARD = 8 / 7;
  readonly horizontal: boolean;
  /** Sentido do ataque: 1 (direita/baixo) ou -1. */
  readonly direction: number;
  readonly ox: number;
  readonly oy: number;
  /** 0 parado, 1 avançando, -1 recuando. */
  state = 0;

  constructor(x: number, y: number, readonly orientation: number) {
    super(TYPE.thwump, x, y);
    this.movable = true;
    this.thinkable = true;
    this.logical = true;
    this.physical = true;
    this.horizontal = orientation === 0 || orientation === 4;
    this.direction = orientation === 0 || orientation === 2 ? 1 : -1;
    this.ox = x;
    this.oy = y;
  }

  override move(host: EntityHost): void {
    if (!this.state) return;
    const speed = this.state === 1 ? Thwump.FORWARD : Thwump.BACKWARD;
    const sd = this.direction * this.state;
    const w = host.world;
    if (!this.horizontal) {
      const yNew = this.y + speed * sd;
      if (this.state === -1 && (yNew - this.oy) * (this.y - this.oy) < 0) {
        this.y = this.oy;
        this.state = 0;
        return;
      }
      const cy = floor12(this.y + sd * 11);
      if (cy !== floor12(yNew + sd * 11) && !w.isEmptyRow(floor12(this.x - 11), floor12(this.x + 11), cy, sd)) {
        this.state = -1;
        return;
      }
      this.y = yNew;
    } else {
      const xNew = this.x + speed * sd;
      if (this.state === -1 && (xNew - this.ox) * (this.x - this.ox) < 0) {
        this.x = this.ox;
        this.state = 0;
        return;
      }
      const cx = floor12(this.x + sd * 11);
      if (cx !== floor12(xNew + sd * 11) && !w.isEmptyColumn(cx, floor12(this.y - 11), floor12(this.y + 11), sd)) {
        this.state = -1;
        return;
      }
      this.x = xNew;
    }
    host.grid.moved(this);
  }

  override think(host: EntityHost): void {
    const n = host.ninja;
    if (this.state || !n.validTarget) return;
    const range = 2 * (Thwump.SEMI_SIDE + n.radius);
    const w = host.world;
    const dirn = this.direction;
    if (!this.horizontal) {
      if (Math.abs(this.x - n.x) >= range) return;
      const ny = floor12(n.y);
      let ty = floor12(this.y - dirn * 11);
      const x1 = floor12(this.x - 11);
      const x2 = floor12(this.x + 11);
      let dy = ny - ty;
      if (dy * dirn < 0) return;
      let i = 0;
      for (i = 0; i < 100; i++) {
        if (!w.isEmptyRow(x1, x2, ty, dirn)) {
          dy = ny - ty;
          break;
        }
        ty += dirn;
      }
      if (i === 100) i = 99;
      if (i > 0 && dy * dirn <= 0) this.state = 1;
    } else {
      if (Math.abs(this.y - n.y) >= range) return;
      const nx = floor12(n.x);
      let tx = floor12(this.x - dirn * 11);
      const y1 = floor12(this.y - 11);
      const y2 = floor12(this.y + 11);
      let dx = nx - tx;
      if (dx * dirn < 0) return;
      let i = 0;
      for (i = 0; i < 100; i++) {
        if (!w.isEmptyColumn(tx, y1, y2, dirn)) {
          dx = nx - tx;
          break;
        }
        tx += dirn;
      }
      if (i === 100) i = 99;
      if (i > 0 && dx * dirn <= 0) this.state = 1;
    }
  }

  override physicalCollision(host: EntityHost): Depenetration | null {
    const n = host.ninja;
    const d = penetrationSquareVsPoint(this.x, this.y, n.x, n.y, Thwump.SEMI_SIDE + n.radius);
    return d ? { nx: d.nx, ny: d.ny, len: d.pen } : null;
  }

  /** Lado de ataque, para desenhar e para a morte por toque. */
  lethalFace(): [number, number, number, number] {
    const s = Thwump.SEMI_SIDE;
    if (this.horizontal) {
      const dx = (s + 2) * this.direction;
      const dy = s - 2;
      return [this.x + dx, this.y - dy, this.x + dx, this.y + dy];
    }
    const dx = s - 2;
    const dy = (s + 2) * this.direction;
    return [this.x - dx, this.y + dy, this.x + dx, this.y + dy];
  }

  override logicalCollision(host: EntityHost): number | null {
    const n = host.ninja;
    if (!n.validTarget) return null;
    const d = penetrationSquareVsPoint(this.x, this.y, n.x, n.y, Thwump.SEMI_SIDE + n.radius + 0.1);
    if (!d) return null;
    const [x1, y1, x2, y2] = this.lethalFace();
    if (overlapCircleVsSegment(n.x, n.y, n.radius + 2, x1, y1, x2, y2)) n.kill('inimigo');
    return d.nx;
  }
}

/** Bloco empurrável: o ninja encosta, ele dispara para o lado oposto e volta. O núcleo é letal. */
export class ShoveThwump extends Entity {
  static readonly SEMI_SIDE = 12;
  static readonly RADIUS = 8;
  readonly ox: number;
  readonly oy: number;
  xdir = 0;
  ydir = 0;
  /** 0 parado, 1 ativado, 2 disparando, 3 voltando. */
  state = 0;
  private activated = false;

  constructor(x: number, y: number) {
    super(TYPE.shoveThwump, x, y);
    this.thinkable = true;
    this.logical = true;
    this.physical = true;
    this.ox = x;
    this.oy = y;
  }

  override think(host: EntityHost): void {
    if (this.state === 1) {
      if (this.activated) {
        this.activated = false;
        return;
      }
      this.state = 2;
    }
    if (this.state === 3) {
      const originDist = Math.abs(this.x - this.ox) + Math.abs(this.y - this.oy);
      if (originDist >= 1) {
        this.moveIfPossible(host, this.xdir, this.ydir, 1);
      } else {
        this.x = this.ox;
        this.y = this.oy;
        this.state = 0;
      }
    } else if (this.state === 2) {
      this.moveIfPossible(host, -this.xdir, -this.ydir, 4);
    }
  }

  private moveIfPossible(host: EntityHost, xdir: number, ydir: number, speed: number): void {
    const w = host.world;
    if (this.ydir === 0) {
      const xNew = this.x + xdir * speed;
      const cx = floor12(this.x);
      if (cx !== floor12(xNew) && !w.isEmptyColumn(cx, floor12(this.y - 8), floor12(this.y + 8), xdir)) {
        this.state = 3;
        return;
      }
      this.x = xNew;
    } else {
      const yNew = this.y + ydir * speed;
      const cy = floor12(this.y);
      if (cy !== floor12(yNew) && !w.isEmptyRow(floor12(this.x - 8), floor12(this.x + 8), cy, ydir)) {
        this.state = 3;
        return;
      }
      this.y = yNew;
    }
    host.grid.moved(this);
  }

  override physicalCollision(host: EntityHost): Depenetration | null {
    const n = host.ninja;
    if (this.state > 1) return null;
    const d = penetrationSquareVsPoint(this.x, this.y, n.x, n.y, ShoveThwump.SEMI_SIDE + n.radius);
    if (!d) return null;
    if (this.state === 0 || this.xdir * d.nx + this.ydir * d.ny >= 0.01) return { nx: d.nx, ny: d.ny, len: d.pen };
    return null;
  }

  override logicalCollision(host: EntityHost): number | null {
    const n = host.ninja;
    const d = penetrationSquareVsPoint(this.x, this.y, n.x, n.y, ShoveThwump.SEMI_SIDE + n.radius + 0.1);
    if (d && this.state <= 1) {
      if (this.state === 0) {
        this.activated = true;
        if (d.other > 0.2) {
          this.xdir = d.nx;
          this.ydir = d.ny;
          this.state = 1;
        }
      } else if (this.xdir * d.nx + this.ydir * d.ny >= 0.01) {
        this.activated = true;
      } else {
        return null;
      }
      return d.nx;
    }
    if (overlapCircles(n.x, n.y, n.radius, this.x, this.y, ShoveThwump.RADIUS)) n.kill('inimigo');
    return null;
  }
}

/** Persegue o ninja com inércia e ricocheteia em tiles e em outras death balls. */
export class DeathBall extends Entity {
  static readonly RADIUS = 5;
  static readonly RADIUS2 = 8;
  static readonly ACCELERATION = 0.04;
  static readonly MAX_SPEED = 0.85;
  static readonly DRAG_MAX_SPEED = 0.9;
  static readonly DRAG_NO_TARGET = 0.95;
  vx = 0;
  vy = 0;

  constructor(x: number, y: number) {
    super(TYPE.deathBall, x, y);
    this.thinkable = true;
    this.logical = true;
  }

  override think(host: EntityHost): void {
    const n = host.ninja;
    if (!n.validTarget) {
      this.vx *= DeathBall.DRAG_NO_TARGET;
      this.vy *= DeathBall.DRAG_NO_TARGET;
    } else {
      let dx = n.x - this.x;
      let dy = n.y - this.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > 0) {
        dx /= dist;
        dy /= dist;
      }
      this.vx += dx * DeathBall.ACCELERATION;
      this.vy += dy * DeathBall.ACCELERATION;
      const speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
      if (speed > DeathBall.MAX_SPEED) {
        let ns = (speed - DeathBall.MAX_SPEED) * DeathBall.DRAG_MAX_SPEED;
        if (ns <= 0.01) ns = 0;
        ns += DeathBall.MAX_SPEED;
        this.vx = (this.vx / speed) * ns;
        this.vy = (this.vy / speed) * ns;
      }
    }
    const xOld = this.x;
    const yOld = this.y;
    this.x += this.vx;
    this.y += this.vy;

    const w = host.world;
    const t = w.sweepCircle(xOld, yOld, this.vx, this.vy, DeathBall.RADIUS2 * 0.5);
    this.x = xOld + t * this.vx;
    this.y = yOld + t * this.vy;

    let nxSum = 0;
    let nySum = 0;
    for (let i = 0; i < 16; i++) {
      const c = w.closestPoint(this.x, this.y, DeathBall.RADIUS2);
      if (c.side === 0) break;
      const dx = this.x - c.x;
      const dy = this.y - c.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const depen = DeathBall.RADIUS2 - dist * c.side;
      if (depen < 0.0000001) break;
      if (dist === 0) return;
      const nx = dx / dist;
      const ny = dy / dist;
      this.x += nx * depen;
      this.y += ny * depen;
      nxSum += nx;
      nySum += ny;
    }

    const nlen = Math.sqrt(nxSum * nxSum + nySum * nySum);
    if (nlen > 0) {
      const dx = nxSum / nlen;
      const dy = nySum / nlen;
      const dot = this.vx * dx + this.vy * dy;
      if (dot < 0) {
        const speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
        const bounce = speed <= 1.35 ? 1 : 2;
        this.vx -= dx * dot * bounce;
        this.vy -= dy * dot * bounce;
      }
    }

    // Ricochete entre death balls: cada uma empurra as criadas depois dela.
    for (const other of host.deathBalls.slice(this.index + 1)) {
      let dx = this.x - other.x;
      let dy = this.y - other.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 16) {
        dx = (dx / dist) * 4;
        dy = (dy / dist) * 4;
        this.vx += dx;
        this.vy += dy;
        other.vx -= dx;
        other.vy -= dy;
      }
    }
    host.grid.moved(this);
  }

  override logicalCollision(host: EntityHost): null {
    const n = host.ninja;
    if (n.validTarget && overlapCircles(this.x, this.y, DeathBall.RADIUS, n.x, n.y, n.radius)) {
      const dx = this.x - n.x;
      const dy = this.y - n.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      this.vx += (dx / dist) * 10;
      this.vy += (dy / dist) * 10;
      n.kill('inimigo');
    }
    return null;
  }
}
