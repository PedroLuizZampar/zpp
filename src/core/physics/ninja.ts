import type { Entity, EntityHost } from '../entities/entities';
import { TYPE } from '../entities/entities';
import type { TileWorld } from './world';

/**
 * Física do ninja, em pixels por quadro a 60 Hz.
 *
 * Os multiplicadores são os valores do jogo original a 40 Hz elevados a 2/3.
 * Não "simplifique" expressões: a ordem das operações faz parte da fidelidade.
 */
export const GRAVITY_FALL = 0.06666666666666665;
export const GRAVITY_JUMP = 0.01111111111111111;
export const GROUND_ACCEL = 0.06666666666666665;
export const AIR_ACCEL = 0.04444444444444444;
export const DRAG_REGULAR = 0.9933221725495059; // 0,99^(2/3)
export const DRAG_SLOW = 0.8617738760127536; // 0,80^(2/3)
export const FRICTION_GROUND = 0.945929024885772; // 0,92^(2/3)
export const FRICTION_GROUND_SLOW = 0.8617738760127536; // 0,80^(2/3)
export const FRICTION_WALL = 0.9113380468927672; // 0,87^(2/3)
export const MAX_HOR_SPEED = 3.333333333333333;
export const MAX_JUMP_DURATION = 45;
export const MAX_SURVIVABLE_IMPACT = 6;
export const MIN_SURVIVABLE_CRUSHING = 0.05;
export const NINJA_RADIUS = 10;

export enum NinjaState {
  Parado = 0,
  Correndo = 1,
  DeslizandoChao = 2,
  Pulando = 3,
  Caindo = 4,
  DeslizandoParede = 5,
  Morto = 6,
  Morrendo = 7,
  Comemorando = 8,
  Desativado = 9,
}

export type DeathCause = 'impacto' | 'esmagamento' | 'mina' | 'inimigo' | 'tempo';

export class Ninja {
  readonly radius = NINJA_RADIUS;
  x: number;
  y: number;
  vx = 0;
  vy = 0;
  state: NinjaState = NinjaState.Parado;
  deathCause: DeathCause | null = null;

  /** -1 esquerda, 0 nada, 1 direita. */
  horInput = 0;
  jumpInput = false;

  airborne = false;
  airborneOld = false;
  walled = false;
  wallNormal = 0;
  floorNormX = 0;
  floorNormY = -1;
  ceilingNormX = 0;
  ceilingNormY = 1;

  private gravity = GRAVITY_FALL;
  private drag = DRAG_REGULAR;
  private jumpInputOld = false;
  private jumpDuration = 0;
  // Tolerâncias: -1 inativo; senão, quadros desde o evento.
  private jumpBuffer = -1;
  private floorBuffer = -1;
  private wallBuffer = -1;
  private launchPadBuffer = -1;
  private lpBoostX = 0;
  private lpBoostY = 0;
  /** Fração do quadro em que tocou a saída (pontuação exata). */
  fractionalFrame = 0;

  // Posição antes da integração deste quadro.
  xOld = 0;
  yOld = 0;
  // Valores de trabalho da fase de colisão.
  private vxOld = 0;
  private vyOld = 0;
  private floorCount = 0;
  private ceilingCount = 0;
  private floorNX = 0;
  private floorNY = 0;
  private ceilingNX = 0;
  private ceilingNY = 0;
  private crushX = 0;
  private crushY = 0;
  private crushLen = 0;
  private crushable = false;

  constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
  }

  get alive(): boolean {
    return this.state < NinjaState.Morto;
  }

  /** Pode interagir com perigos e objetos? (não morto, não comemorando, não desativado) */
  get validTarget(): boolean {
    return this.state !== NinjaState.Morto && this.state !== NinjaState.Comemorando && this.state !== NinjaState.Desativado;
  }

  /** Arrasto e gravidade antes da colisão. */
  integrate(): void {
    this.vx *= this.drag;
    this.vy *= this.drag;
    this.vy += this.gravity;
    this.xOld = this.x;
    this.yOld = this.y;
    this.x += this.vx;
    this.y += this.vy;
  }

  preCollision(): void {
    this.vxOld = this.vx;
    this.vyOld = this.vy;
    this.floorCount = 0;
    this.ceilingCount = 0;
    this.floorNX = 0;
    this.floorNY = 0;
    this.ceilingNX = 0;
    this.ceilingNY = 0;
    this.crushable = false;
    this.crushX = 0;
    this.crushY = 0;
    this.crushLen = 0;
  }

  /** Colisão física com entidades (plataformas de mão única, bounce blocks). */
  collideVsObjects(host: EntityHost): void {
    for (const e of host.grid.near(this.x, this.y)) {
      if (!e.physical) continue;
      const d = e.physicalCollision!(host);
      if (!d) continue;
      const popX = d.nx * d.len;
      const popY = d.ny * d.len;
      this.x += popX;
      this.y += popY;
      if (e.type !== TYPE.bounceBlock) {
        this.crushX += popX;
        this.crushY += popY;
        this.crushLen += d.len;
      }
      // Só o thwump esmaga.
      if (e.type === TYPE.thwump) this.crushable = true;
      // Blocos que empurram passam o empurrão para a velocidade.
      if (e.type === TYPE.bounceBlock || e.type === TYPE.thwump || e.type === TYPE.shoveThwump) {
        this.vx += popX;
        this.vy += popY;
      }
      if (e.type === TYPE.plataforma) {
        const nvx = (this.vx * d.ny - this.vy * d.nx) * d.ny;
        const nvy = (this.vx * d.ny - this.vy * d.nx) * -d.nx;
        this.vx = nvx;
        this.vy = nvy;
      }
      if (d.ny >= -0.0001) {
        this.ceilingCount++;
        this.ceilingNX += d.nx;
        this.ceilingNY += d.ny;
      } else {
        this.floorCount++;
        this.floorNX += d.nx;
        this.floorNY += d.ny;
      }
    }
  }

  collideVsTiles(world: TileWorld): void {
    // Varredura contra tunelamento: recua até o primeiro contato (com meio raio).
    let dx = this.x - this.xOld;
    let dy = this.y - this.yOld;
    const t = world.sweepCircle(this.xOld, this.yOld, dx, dy, NINJA_RADIUS * 0.5);
    this.x = this.xOld + t * dx;
    this.y = this.yOld + t * dy;

    // Até 32 depenetrações pelo ponto mais próximo.
    for (let i = 0; i < 32; i++) {
      const c = world.closestPoint(this.x, this.y, NINJA_RADIUS);
      if (c.side === 0) break;
      dx = this.x - c.x;
      dy = this.y - c.y;
      if (Math.abs(dx) <= 0.0000001) dx = 0;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const depenLen = NINJA_RADIUS - dist * c.side;
      if (dist === 0 || depenLen < 0.0000001) return;
      const depenX = (dx / dist) * depenLen;
      const depenY = (dy / dist) * depenLen;
      this.x += depenX;
      this.y += depenY;
      this.crushX += depenX;
      this.crushY += depenY;
      this.crushLen += depenLen;
      // Projeta a velocidade na superfície só se estiver indo contra ela.
      if (this.vx * dx + this.vy * dy < 0) {
        const distSq = dist * dist;
        const nvx = ((this.vx * dy - this.vy * dx) / distSq) * dy;
        const nvy = ((this.vx * dy - this.vy * dx) / distSq) * -dx;
        this.vx = nvx;
        this.vy = nvy;
      }
      if (dy >= -0.0001) {
        // Teto (ou parede).
        this.ceilingCount++;
        this.ceilingNX += dx / dist;
        this.ceilingNY += dy / dist;
      } else {
        this.floorCount++;
        this.floorNX += dx / dist;
        this.floorNY += dy / dist;
      }
    }
  }

  /** Parede, chão, teto e mortes por impacto ou esmagamento. */
  postCollision(host: EntityHost): void {
    const world = host.world;
    let wallNormal = 0;
    // Colisões lógicas: ouro, interruptores, minas, launch pad; e paredes de entidades.
    const near: Entity[] = host.grid.near(this.x, this.y);
    for (const e of near) {
      if (!e.logical) continue;
      const r = e.logicalCollision!(host);
      if (!r) continue;
      if (e.type === TYPE.launchPad && Array.isArray(r)) {
        const bx = (r[0] * 2) / 3;
        const by = (r[1] * 2) / 3;
        this.x += bx;
        this.y += by;
        this.vx = bx;
        this.vy = by;
        this.floorCount = 0;
        this.floorBuffer = -1;
        const len = Math.sqrt(bx * bx + by * by);
        this.lpBoostX = bx / len;
        this.lpBoostY = by / len;
        this.launchPadBuffer = 0;
        if (this.state === NinjaState.Pulando) this.gravity = GRAVITY_FALL;
        this.state = NinjaState.Caindo;
      } else if (!wallNormal && typeof r === 'number') {
        wallNormal = r;
      }
    }

    const rad = NINJA_RADIUS + 0.1;
    for (const s of world.segmentsIn(this.x - rad, this.y - rad, this.x + rad, this.y + rad)) {
      const c = s.closestPoint(this.x, this.y);
      const dx = this.x - c.x;
      const dy = this.y - c.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (Math.abs(dy) < 0.00001 && dist > 0 && dist <= rad && !wallNormal) wallNormal = dx / dist;
    }

    this.airborneOld = this.airborne;
    this.airborne = true;
    this.walled = false;
    if (wallNormal) {
      this.walled = true;
      this.wallNormal = wallNormal;
    }

    if (this.floorCount > 0) {
      this.airborne = false;
      const len = Math.sqrt(this.floorNX * this.floorNX + this.floorNY * this.floorNY);
      if (len === 0) {
        this.floorNormX = 0;
        this.floorNormY = -1;
      } else {
        this.floorNormX = this.floorNX / len;
        this.floorNormY = this.floorNY / len;
      }
      if (this.state !== NinjaState.Comemorando && this.airborneOld) {
        const impact = -(this.floorNormX * this.vxOld + this.floorNormY * this.vyOld);
        if (impact > MAX_SURVIVABLE_IMPACT - (4 / 3) * Math.abs(this.floorNormY)) {
          this.vx = this.vxOld;
          this.vy = this.vyOld;
          this.kill('impacto');
        }
      }
    }

    if (this.ceilingCount > 0) {
      const len = Math.sqrt(this.ceilingNX * this.ceilingNX + this.ceilingNY * this.ceilingNY);
      if (len === 0) {
        this.ceilingNormX = 0;
        this.ceilingNormY = 1;
      } else {
        this.ceilingNormX = this.ceilingNX / len;
        this.ceilingNormY = this.ceilingNY / len;
      }
      if (this.state !== NinjaState.Comemorando) {
        const impact = -(this.ceilingNormX * this.vxOld + this.ceilingNormY * this.vyOld);
        if (impact > MAX_SURVIVABLE_IMPACT - (4 / 3) * Math.abs(this.ceilingNormY)) {
          this.vx = this.vxOld;
          this.vy = this.vyOld;
          this.kill('impacto');
        }
      }
    }

    // Esmagamento: só quando um thwump participou do empurrão.
    if (this.crushable && this.crushLen > 0) {
      if (Math.sqrt(this.crushX * this.crushX + this.crushY * this.crushY) / this.crushLen < MIN_SURVIVABLE_CRUSHING) {
        this.kill('esmagamento');
      }
    }
  }

  private floorJump(): void {
    this.jumpBuffer = -1;
    this.floorBuffer = -1;
    this.launchPadBuffer = -1;
    this.state = NinjaState.Pulando;
    this.gravity = GRAVITY_JUMP;
    let jx: number;
    let jy: number;
    if (this.floorNormX === 0) {
      jx = 0;
      jy = -2;
    } else {
      const dx = this.floorNormX;
      const dy = this.floorNormY;
      if (this.vx * dx >= 0) {
        // Descendo a rampa.
        if (this.vx * this.horInput >= 0) {
          jx = (2 / 3) * dx;
          jy = 2 * dy;
        } else {
          jx = 0;
          jy = -1.4;
        }
      } else if (this.vx * this.horInput > 0) {
        // Subindo, com input a favor.
        jx = 0;
        jy = -1.4;
      } else {
        // Pulo perpendicular à rampa.
        this.vx = 0;
        jx = (2 / 3) * dx;
        jy = 2 * dy;
      }
    }
    if (this.vy > 0) this.vy = 0;
    this.vx += jx;
    this.vy += jy;
    this.x += jx;
    this.y += jy;
    this.jumpDuration = 0;
  }

  private wallJump(): void {
    let jx: number;
    let jy: number;
    if (this.horInput * this.wallNormal < 0 && this.state === NinjaState.DeslizandoParede) {
      jx = 2 / 3;
      jy = -1;
    } else {
      jx = 1;
      jy = -1.4;
    }
    this.state = NinjaState.Pulando;
    this.gravity = GRAVITY_JUMP;
    if (this.vx * this.wallNormal < 0) this.vx = 0;
    if (this.vy > 0) this.vy = 0;
    this.vx += jx * this.wallNormal;
    this.vy += jy;
    this.x += jx * this.wallNormal;
    this.y += jy;
    this.jumpBuffer = -1;
    this.wallBuffer = -1;
    this.launchPadBuffer = -1;
    this.jumpDuration = 0;
  }

  private launchPadJump(): void {
    this.floorBuffer = -1;
    this.wallBuffer = -1;
    this.jumpBuffer = -1;
    this.launchPadBuffer = -1;
    let scale = 2 * Math.abs(this.lpBoostX) + 2;
    if (scale === 2) scale = 1.7;
    this.vx += (this.lpBoostX * scale * 2) / 3;
    this.vy += (this.lpBoostY * scale * 2) / 3;
  }

  /** Lê o input e decide: troca de estado, aceleração, atrito, pulos. */
  think(): void {
    const newJump = this.jumpInput && !this.jumpInputOld;
    this.jumpInputOld = this.jumpInput;

    // Avança as tolerâncias (pulo, parede e chão valem 5 quadros; launch pad, 4).
    this.launchPadBuffer = this.launchPadBuffer > -1 && this.launchPadBuffer < 3 ? this.launchPadBuffer + 1 : -1;
    const inLpBuffer = this.launchPadBuffer > -1 && this.launchPadBuffer < 4;
    this.jumpBuffer = this.jumpBuffer > -1 && this.jumpBuffer < 5 ? this.jumpBuffer + 1 : -1;
    const inJumpBuffer = this.jumpBuffer > -1 && this.jumpBuffer < 5;
    this.wallBuffer = this.wallBuffer > -1 && this.wallBuffer < 5 ? this.wallBuffer + 1 : -1;
    const inWallBuffer = this.wallBuffer > -1 && this.wallBuffer < 5;
    this.floorBuffer = this.floorBuffer > -1 && this.floorBuffer < 5 ? this.floorBuffer + 1 : -1;
    const inFloorBuffer = this.floorBuffer > -1 && this.floorBuffer < 5;

    if (newJump && this.airborne) this.jumpBuffer = 0;
    if (this.walled) this.wallBuffer = 0;
    if (!this.airborne) this.floorBuffer = 0;

    if (this.state === NinjaState.Morto || this.state === NinjaState.Desativado) return;
    if (this.state === NinjaState.Morrendo) {
      this.state = NinjaState.Morto;
      return;
    }
    if (this.state === NinjaState.Comemorando) {
      this.drag = this.airborne ? DRAG_REGULAR : DRAG_SLOW;
      return;
    }

    const h = this.horInput;
    if (!this.airborne) {
      const vxNew = this.vx + GROUND_ACCEL * h;
      if (Math.abs(vxNew) < MAX_HOR_SPEED) this.vx = vxNew;
      if (this.state > NinjaState.DeslizandoChao) {
        if (this.state === NinjaState.Pulando) this.gravity = GRAVITY_FALL;
        this.state = this.vx * h <= 0 ? NinjaState.DeslizandoChao : NinjaState.Correndo;
      }
      if (inJumpBuffer || newJump) {
        this.floorJump();
        return;
      }
      const projection = Math.abs(this.vy * this.floorNormX - this.vx * this.floorNormY);
      if (this.state === NinjaState.DeslizandoChao) {
        if (h * projection * this.vx > 0) {
          this.state = NinjaState.Correndo;
          return;
        }
        if (projection < 0.1 && this.floorNormX === 0) {
          this.state = NinjaState.Parado;
          return;
        }
        if (this.vy < 0 && this.floorNormX !== 0) {
          // Atrito subindo a rampa: fórmula estranha, mas é a do jogo.
          const speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
          const fric = Math.abs(this.vx * (1 - FRICTION_GROUND) * this.floorNormY);
          const fric2 = speed - fric * (this.floorNormY * this.floorNormY);
          this.vx = (this.vx / speed) * fric2;
          this.vy = (this.vy / speed) * fric2;
          return;
        }
        this.vx *= FRICTION_GROUND;
        return;
      }
      if (this.state === NinjaState.Correndo) {
        if (h * projection * this.vx > 0) {
          // Segurando morro abaixo ou no plano: nada a fazer.
          if (h * this.floorNormX >= 0) return;
          if (Math.abs(vxNew) < MAX_HOR_SPEED) {
            const boost = (GROUND_ACCEL / 2) * h;
            this.vx += boost * this.floorNormY * this.floorNormY;
            this.vy += boost * this.floorNormY * -this.floorNormX;
          }
          return;
        }
        this.state = NinjaState.DeslizandoChao;
        return;
      }
      // Parado.
      if (h) {
        this.state = NinjaState.Correndo;
        return;
      }
      if (projection < 0.1) {
        this.vx *= FRICTION_GROUND_SLOW;
        return;
      }
      this.state = NinjaState.DeslizandoChao;
      return;
    }

    // No ar.
    const vxNew = this.vx + AIR_ACCEL * h;
    if (Math.abs(vxNew) < MAX_HOR_SPEED) this.vx = vxNew;
    if (this.state < NinjaState.Pulando) {
      this.state = NinjaState.Caindo;
      return;
    }
    if (this.state === NinjaState.Pulando) {
      this.jumpDuration++;
      if (!this.jumpInput || this.jumpDuration > MAX_JUMP_DURATION) {
        this.gravity = GRAVITY_FALL;
        this.state = NinjaState.Caindo;
        return;
      }
    }
    if (inJumpBuffer || newJump) {
      if (this.walled || inWallBuffer) {
        this.wallJump();
        return;
      }
      if (inFloorBuffer) {
        this.floorJump();
        return;
      }
      if (inLpBuffer && newJump) {
        this.launchPadJump();
        return;
      }
    }
    if (!this.walled) {
      if (this.state === NinjaState.DeslizandoParede) this.state = NinjaState.Caindo;
    } else if (this.state === NinjaState.DeslizandoParede) {
      if (h * this.wallNormal <= 0) this.vy *= FRICTION_WALL;
      else this.state = NinjaState.Caindo;
    } else if (this.vy > 0 && h * this.wallNormal < 0) {
      if (this.state === NinjaState.Pulando) this.gravity = GRAVITY_FALL;
      this.state = NinjaState.DeslizandoParede;
    }
  }

  kill(cause: DeathCause): void {
    if (this.state < NinjaState.Morto) {
      if (this.state === NinjaState.Pulando) this.gravity = GRAVITY_FALL;
      this.state = NinjaState.Morrendo;
      this.deathCause = cause;
    }
  }

  win(): void {
    if (this.state < NinjaState.Morto) {
      if (this.state === NinjaState.Pulando) this.gravity = GRAVITY_FALL;
      this.state = NinjaState.Comemorando;
    }
  }
}
