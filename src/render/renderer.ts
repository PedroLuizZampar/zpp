import { CELL, GRID_COLS, GRID_ROWS, ROOM_H, ROOM_W } from '../core/constants';
import { unpackInput } from '../core/input';
import {
  BoostPad, BounceBlock, DoorBase, Exit, ExitSwitch, Gold, LaunchPad, Mine, OneWayPlatform, RegularDoor,
  SwitchDoor, type Entity,
} from '../core/entities/entities';
import { DeathBall, Drone, Floorguard, ShoveThwump, Thwump } from '../core/entities/enemies';
import { tileIndex, type Level } from '../core/level';
import { NinjaState } from '../core/physics/ninja';
import { START_TIME_FRAMES, type Simulation } from '../core/sim';
import { tileShape } from '../core/tiles';
import type { Palette } from './palette';
import { groundPose, poseFor, poseSegments, type Point } from './stickNinja';

/** Pedaço do boneco desmontado na morte (só visual). */
interface Piece {
  a: Point;
  b: Point;
  vx: number;
  vy: number;
  spin: number;
}

/** Borda sólida de uma célula em volta da sala. */
const BORDER = CELL;
const SHADOW = 3;
export const VIEW_W = ROOM_W + BORDER * 2;
export const VIEW_H = ROOM_H + BORDER * 2;

/**
 * Desenho com Canvas 2D, só formas chapadas. O renderer apenas LÊ o estado;
 * nunca altera a simulação.
 */
export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private tileLayer: HTMLCanvasElement | null = null;
  // Estado só de animação; reiniciado quando a simulação recomeça.
  private animFrame = -1;
  private runPhase = 0;
  private facing = 1;
  private pieces: Piece[] | null = null;
  private deathAt = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly palette: Palette,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponível');
    this.ctx = ctx;
  }

  /** Ajusta o canvas à janela, com escala inteira quando cabe. */
  fit(): void {
    const dpr = window.devicePixelRatio || 1;
    const raw = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
    const scale = raw >= 1 ? Math.floor(raw) : raw;
    this.canvas.style.width = `${Math.floor(VIEW_W * scale)}px`;
    this.canvas.style.height = `${Math.floor(VIEW_H * scale)}px`;
    this.canvas.width = Math.floor(VIEW_W * scale * dpr);
    this.canvas.height = Math.floor(VIEW_H * scale * dpr);
    this.ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  }

  /** Os tiles não mudam durante a fase: desenha uma vez numa camada própria. */
  setLevel(level: Level): void {
    const layer = document.createElement('canvas');
    layer.width = VIEW_W;
    layer.height = VIEW_H;
    const g = layer.getContext('2d')!;
    const p = this.palette;

    // Borda sólida.
    g.fillStyle = p.tile;
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    g.fillStyle = p.fundo;
    g.fillRect(BORDER, BORDER, ROOM_W, ROOM_H);

    // Sombra deslocada primeiro, tile por cima, ambos recortados à sala.
    g.save();
    g.beginPath();
    g.rect(BORDER, BORDER, ROOM_W, ROOM_H);
    g.clip();
    for (const [color, offset] of [[p.tileSombra, SHADOW], [p.tile, 0]] as const) {
      g.fillStyle = color;
      for (let row = 0; row < GRID_ROWS; row++) {
        for (let col = 0; col < GRID_COLS; col++) {
          const id = level.tiles[tileIndex(col, row)]!;
          if (id === 0) continue;
          tracePolygon(g, tileShape(id).polygon, BORDER + col * CELL + offset, BORDER + row * CELL + offset);
          g.fill();
        }
      }
    }
    g.restore();
    this.tileLayer = layer;
  }

  draw(sim: Simulation): void {
    const g = this.ctx;
    if (this.tileLayer) g.drawImage(this.tileLayer, 0, 0);

    // Coordenadas do mundo já contam a partir do canto da borda.
    // Portas primeiro (são parte da parede), depois o resto.
    for (const e of sim.entities) if (e instanceof DoorBase) this.drawDoor(e);
    for (const e of sim.entities) if (!(e instanceof DoorBase) || e instanceof SwitchDoor) this.drawEntity(e, sim);

    this.drawNinja(sim);
    this.drawHud(sim);
  }

  private drawDoor(d: DoorBase): void {
    const g = this.ctx;
    const p = this.palette;
    const locked = d instanceof SwitchDoor && !d.trap;
    g.fillStyle = locked ? p.interruptor : p.movel;
    const [w, h] = d.vertical ? [4, 24] : [24, 4];
    if (d.closed) {
      g.fillRect(d.doorX - w / 2, d.doorY - h / 2, w, h);
    } else {
      // Aberta: só as duas pontas, como batentes.
      const [bw, bh] = d.vertical ? [4, 3] : [3, 4];
      g.fillRect(d.doorX - w / 2, d.doorY - h / 2, bw, bh);
      g.fillRect(d.doorX + w / 2 - bw, d.doorY + h / 2 - bh, bw, bh);
    }
  }

  private drawEntity(e: Entity, sim: Simulation): void {
    const g = this.ctx;
    const p = this.palette;
    const { x, y } = e;
    if (e instanceof Gold) {
      if (!e.active) return;
      g.fillStyle = p.ouro;
      g.fillRect(x - 5, y - 5, 10, 10);
    } else if (e instanceof Mine) {
      if (e.state === 0) {
        g.fillStyle = p.perigo;
        circle(g, x, y, 4);
        g.fillRect(x - 6, y - 1, 12, 2);
        g.fillRect(x - 1, y - 6, 2, 12);
      } else {
        g.strokeStyle = e.state === 2 ? p.perigo : p.movel;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, y, 4, 0, Math.PI * 2);
        g.stroke();
      }
    } else if (e instanceof Exit) {
      const open = sim.exitOpen;
      g.fillStyle = p.saida;
      if (open) {
        g.fillRect(x - 12, y - 12, 24, 24);
        g.fillStyle = p.fundo;
        g.fillRect(x - 1, y - 12, 2, 24);
      } else {
        g.lineWidth = 2;
        g.strokeStyle = p.saida;
        g.strokeRect(x - 11, y - 11, 22, 22);
      }
    } else if (e instanceof ExitSwitch) {
      if (!e.active) return;
      g.fillStyle = p.saida;
      g.fillRect(x - 6, y - 6, 12, 12);
      g.fillStyle = p.fundo;
      g.fillRect(x - 3, y - 3, 6, 6);
    } else if (e instanceof SwitchDoor) {
      if (!e.active) return;
      g.fillStyle = e.trap ? p.movel : p.interruptor;
      g.fillRect(x - 5, y - 5, 10, 10);
    } else if (e instanceof LaunchPad) {
      // Triângulo apontando na direção do arremesso.
      const a = Math.atan2(e.ny, e.nx);
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.fillStyle = p.interruptor;
      g.beginPath();
      g.moveTo(6, 0);
      g.lineTo(-2, -8);
      g.lineTo(-2, 8);
      g.closePath();
      g.fill();
      g.restore();
    } else if (e instanceof OneWayPlatform) {
      const a = Math.atan2(e.ny, e.nx);
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.fillStyle = p.movel;
      g.fillRect(-3, -12, 3, 24);
      g.restore();
    } else if (e instanceof BounceBlock) {
      g.fillStyle = p.movel;
      g.fillRect(x - 9, y - 9, 18, 18);
      g.fillStyle = p.fundo;
      g.fillRect(x - 4, y - 4, 8, 8);
    } else if (e instanceof BoostPad) {
      g.strokeStyle = p.interruptor;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, 5, 0, Math.PI * 2);
      g.stroke();
    } else if (e instanceof Drone) {
      this.drawDrone(e);
    } else if (e instanceof Floorguard) {
      // Bloco baixo com um olho que olha para onde corre.
      g.fillStyle = p.drone;
      g.fillRect(x - 6, y - 6, 12, 12);
      g.fillStyle = p.perigo;
      g.fillRect(x - 1.5 + e.state * 2.5, y - 3, 3, 3);
    } else if (e instanceof Thwump) {
      g.fillStyle = p.movel;
      g.fillRect(x - 9, y - 9, 18, 18);
      // A face de ataque é a única parte que mata.
      const [x1, y1, x2, y2] = e.lethalFace();
      const inset = e.horizontal ? [-e.direction * 2, 0] : [0, -e.direction * 2];
      g.strokeStyle = p.perigo;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(x1 + inset[0]!, y1 + inset[1]!);
      g.lineTo(x2 + inset[0]!, y2 + inset[1]!);
      g.stroke();
      if (e.state === 1) {
        g.fillStyle = p.perigo;
        g.fillRect(x - 2, y - 2, 4, 4);
      }
    } else if (e instanceof ShoveThwump) {
      // Casca empurrável; o núcleo letal fica exposto quando ela dispara.
      g.strokeStyle = p.movel;
      g.lineWidth = 3;
      g.strokeRect(x - 10.5, y - 10.5, 21, 21);
      if (e.state <= 1) {
        g.fillStyle = p.movel;
        g.fillRect(x - 7, y - 7, 14, 14);
      }
      g.fillStyle = p.perigo;
      circle(g, x, y, e.state <= 1 ? 3 : 6);
    } else if (e instanceof DeathBall) {
      g.strokeStyle = p.drone;
      g.lineWidth = 1;
      g.beginPath();
      g.arc(x, y, 7.5, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = p.perigo;
      circle(g, x, y, 5);
    } else if (e instanceof RegularDoor) {
      // A porta comum já foi desenhada.
    }
  }

  private drawDrone(e: Drone): void {
    const g = this.ctx;
    const p = this.palette;
    const r = e.radius;
    g.fillStyle = p.drone;
    circle(g, e.x, e.y, r);
    // Olho na direção em que patrulha.
    const [dx, dy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][e.dir]!;
    g.fillStyle = p.perigo;
    circle(g, e.x + dx! * r * 0.45, e.y + dy! * r * 0.45, r * 0.38);
  }

  /** Avança o estado de animação pelos quadros simulados desde o último desenho. */
  private animate(sim: Simulation): void {
    const n = sim.ninja;
    if (sim.frame < this.animFrame || this.animFrame < 0) {
      this.runPhase = 0;
      this.pieces = null;
      this.facing = 1;
      this.animFrame = sim.frame;
    }
    const dead = n.state === NinjaState.Morto || n.state === NinjaState.Morrendo;
    for (; this.animFrame < sim.frame; this.animFrame++) {
      if (n.state === NinjaState.Correndo) this.runPhase += 0.12 + Math.abs(n.vx) * 0.17;
      if (this.pieces) {
        for (const pc of this.pieces) {
          pc.vy += 0.12;
          pc.vx *= 0.97;
          const cx = (pc.a[0] + pc.b[0]) / 2 + pc.vx;
          const cy = (pc.a[1] + pc.b[1]) / 2 + pc.vy;
          const hx = (pc.b[0] - pc.a[0]) / 2;
          const hy = (pc.b[1] - pc.a[1]) / 2;
          const c = Math.cos(pc.spin);
          const s = Math.sin(pc.spin);
          const rx = hx * c - hy * s;
          const ry = hx * s + hy * c;
          pc.a = [cx - rx, cy - ry];
          pc.b = [cx + rx, cy + ry];
        }
      }
    }
    if (n.state === NinjaState.DeslizandoParede) this.facing = -n.wallNormal || this.facing;
    else if (n.horInput) this.facing = n.horInput;
    else if (Math.abs(n.vx) > 0.2) this.facing = Math.sign(n.vx);

    if (dead && !this.pieces) {
      this.deathAt = sim.frame;
      // Desmonta o boneco: cada segmento sai com a velocidade do ninja e um giro próprio.
      const pose = groundPose(poseFor(this.poseInput(sim)));
      this.pieces = poseSegments(pose).map(([a, b], i) => {
        const wa = this.toWorld(n.x, n.y, a);
        const wb = this.toWorld(n.x, n.y, b);
        const mx = (wa[0] + wb[0]) / 2 - n.x;
        const my = (wa[1] + wb[1]) / 2 - n.y;
        return {
          a: wa, b: wb,
          vx: n.vx * 0.6 + mx * 0.18 + Math.sin(i * 7.3) * 0.6,
          vy: n.vy * 0.6 + my * 0.18 - 1.2,
          spin: Math.sin(i * 3.1) * 0.25,
        };
      });
    }
  }

  private poseInput(sim: Simulation) {
    const n = sim.ninja;
    return {
      state: n.state, vx: n.vx * this.facing, vy: n.vy, phase: this.runPhase, frame: sim.frame,
      floorNormX: n.airborne ? 0 : n.floorNormX * this.facing,
    };
  }

  private toWorld(x: number, y: number, [px, py]: Point): Point {
    return [x + px * this.facing, y + py];
  }

  /** Ninja de palito com faixa na cabeça; na morte, os pedaços se espalham. */
  private drawNinja(sim: Simulation): void {
    this.animate(sim);
    const g = this.ctx;
    const n = sim.ninja;
    const p = this.palette;
    g.lineCap = 'round';
    g.lineJoin = 'round';

    if (this.pieces) {
      const age = sim.frame - this.deathAt;
      g.globalAlpha = Math.max(0.25, 1 - age / 40);
      g.strokeStyle = p.perigo;
      g.lineWidth = 2;
      g.beginPath();
      for (const pc of this.pieces) {
        g.moveTo(pc.a[0], pc.a[1]);
        g.lineTo(pc.b[0], pc.b[1]);
      }
      g.stroke();
      g.globalAlpha = 1;
      return;
    }

    let pose = poseFor(this.poseInput(sim));
    if (!n.airborne) pose = groundPose(pose);
    const w = (pt: Point) => this.toWorld(n.x, n.y, pt);

    // Faixa: duas pontas que ficam para trás do movimento e ondulam.
    const head = w(pose.head);
    const knot: Point = [head[0] - this.facing * 2.6, head[1] - 0.6];
    g.strokeStyle = p.faixa;
    g.lineWidth = 1.5;
    g.beginPath();
    for (const k of [0, 1]) {
      const wave = Math.sin(sim.frame * 0.3 + k * 1.7) * 1.4;
      const tx = knot[0] - this.facing * (6 + k * 2) - n.vx * 1.6;
      const ty = knot[1] + 1.5 + k * 1.5 - n.vy * 1.6 + wave;
      g.moveTo(knot[0], knot[1]);
      g.quadraticCurveTo((knot[0] + tx) / 2, (knot[1] + ty) / 2 - wave, tx, ty);
    }
    g.stroke();

    g.strokeStyle = p.ninja;
    g.lineWidth = 2;
    g.beginPath();
    for (const [a, b] of poseSegments(pose)) {
      const wa = w(a);
      const wb = w(b);
      g.moveTo(wa[0], wa[1]);
      g.lineTo(wb[0], wb[1]);
    }
    g.stroke();
    g.fillStyle = p.ninja;
    circle(g, head[0], head[1], 3.3);
  }

  private drawHud(sim: Simulation): void {
    const g = this.ctx;
    const p = this.palette;
    const level = sim.level;
    // Barra de tempo fina no topo da borda.
    const frac = Math.min(1, sim.timeLeft / START_TIME_FRAMES);
    g.fillStyle = p.tileSombra;
    g.fillRect(0, 0, VIEW_W, 3);
    g.fillStyle = sim.timeLeft < 10 * 60 ? p.perigo : p.ouro;
    g.fillRect(0, 0, VIEW_W * frac, 3);

    const { left, right, jump } = unpackInput(sim.input);
    g.fillStyle = p.texto;
    g.font = '12px ui-monospace, monospace';
    g.textBaseline = 'middle';
    const keys = `${left ? '◀' : '·'} ${jump ? '▲' : '·'} ${right ? '▶' : '·'}`;
    const secs = (sim.timeLeft / 60).toFixed(1);
    g.fillText(`${level.nome}   ${secs} s   ouro ${sim.goldCollected}/${sim.goldTotal}   ${keys}`, 8, BORDER / 2 + 1);

    if (sim.won) {
      g.textAlign = 'center';
      g.font = '20px ui-monospace, monospace';
      g.fillText('fase concluída', VIEW_W / 2, VIEW_H / 2);
      g.textAlign = 'left';
    }
  }
}

function tracePolygon(g: CanvasRenderingContext2D, poly: readonly (readonly [number, number])[], ox: number, oy: number): void {
  g.beginPath();
  poly.forEach(([x, y], i) => {
    const px = ox + x * CELL;
    const py = oy + y * CELL;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  });
  g.closePath();
}

function circle(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}
