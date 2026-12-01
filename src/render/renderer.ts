import { CELL, GRID_COLS, GRID_ROWS, ROOM_H, ROOM_W } from '../core/constants';
import { unpackInput } from '../core/input';
import {
  BoostPad, BounceBlock, DoorBase, Exit, ExitSwitch, Gold, LaunchPad, Mine, OneWayPlatform, RegularDoor,
  SwitchDoor, type Entity,
} from '../core/entities/entities';
import { DeathBall, Drone, Floorguard, ShoveThwump, Thwump } from '../core/entities/enemies';
import { tileIndex, type Level } from '../core/level';
import { START_TIME_FRAMES, type Simulation } from '../core/sim';
import { tileShape } from '../core/tiles';
import type { Efeitos } from './efeitos';
import { BONES, HEAD } from './ninjaAnim';
import { withAlpha, type Palette } from './palette';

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
  private level: Level | null = null;
  private fx: Efeitos | null = null;
  /** Mensagem curta no HUD (troca de paleta, som ligado/desligado). */
  private toast: { text: string; until: number } | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private palette: Palette,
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
    this.level = level;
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

  setPalette(palette: Palette): void {
    this.palette = palette;
    if (this.level) this.setLevel(this.level);
  }

  showToast(text: string, now: number): void {
    this.toast = { text, until: now + 1500 };
  }

  draw(sim: Simulation, fx: Efeitos, opts: { trail: boolean; now: number }): void {
    const g = this.ctx;
    this.fx = fx;
    g.save();
    if (fx.shake > 0) {
      const k = fx.shake;
      g.translate(Math.sin(sim.frame * 2.1) * k * 0.5, Math.cos(sim.frame * 2.9) * k * 0.5);
    }
    g.fillStyle = this.palette.tile;
    g.fillRect(-8, -8, VIEW_W + 16, VIEW_H + 16);
    if (this.tileLayer) g.drawImage(this.tileLayer, 0, 0);
    if (opts.trail) this.drawTrail(fx);

    // Coordenadas do mundo já contam a partir do canto da borda.
    // Portas primeiro (são parte da parede), depois o resto.
    for (const e of sim.entities) if (e instanceof DoorBase) this.drawDoor(e);
    for (const e of sim.entities) if (!(e instanceof DoorBase) || e instanceof SwitchDoor) this.drawEntity(e, sim);

    this.drawNinja(fx);
    fx.particles.draw(g, this.palette);
    g.restore();
    this.drawHud(sim, opts.now);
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
        // Armando: pisca entre ouro e perigo até armar.
        const arming = e.state === 2 && Math.floor(sim.frame / 4) % 2 === 0;
        g.strokeStyle = arming ? p.perigo : e.state === 2 ? p.ouro : p.movel;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, y, 4, 0, Math.PI * 2);
        g.stroke();
      }
    } else if (e instanceof Exit) {
      g.lineWidth = 2;
      g.strokeStyle = p.saida;
      g.strokeRect(x - 11, y - 11, 22, 22);
      const at = this.fx?.exitOpenedAt.get(e);
      if (sim.exitOpen) {
        // Duas folhas que se abrem para os lados em 12 quadros.
        const t = at === undefined ? 1 : Math.min(1, (sim.frame - at) / 12);
        const ease = 1 - (1 - t) * (1 - t);
        const w = 10 * (1 - ease);
        g.fillStyle = p.saida;
        g.fillRect(x - 10, y - 10, w, 20);
        g.fillRect(x + 10 - w, y - 10, w, 20);
        g.fillRect(x - 10, y - 10, 2, 20);
        g.fillRect(x + 8, y - 10, 2, 20);
      } else {
        g.fillStyle = p.saida;
        g.fillRect(x - 10, y - 10, 9.5, 20);
        g.fillRect(x + 0.5, y - 10, 9.5, 20);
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
      // Olho: acompanha o ninja parado; pisca ao avançar.
      const at = this.fx?.thwumpAt.get(e);
      const blink = at !== undefined && sim.frame - at < 6;
      const n = sim.ninja;
      const d = Math.hypot(n.x - x, n.y - y) || 1;
      const ex = e.state === 0 ? ((n.x - x) / d) * 2 : 0;
      const ey = e.state === 0 ? ((n.y - y) / d) * 2 : 0;
      g.fillStyle = e.state === 1 ? p.perigo : p.fundo;
      if (blink) g.fillRect(x - 3, y - 0.5 + ey, 6, 1.5);
      else g.fillRect(x - 2 + ex, y - 2 + ey, 4, 4);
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

  /** Ninja de palito (13 articulações) com a faixa; na morte, o ragdoll. */
  private drawNinja(fx: Efeitos): void {
    const g = this.ctx;
    const p = this.palette;
    const a = fx.ninja;
    const j = a.joints;
    if (!j.length) return;
    g.lineCap = 'round';
    g.lineJoin = 'round';

    if (a.band) {
      g.strokeStyle = p.faixa;
      g.lineWidth = 1.5;
      g.beginPath();
      a.band.pts.forEach((pt, i) => (i ? g.lineTo(pt.x, pt.y) : g.moveTo(pt.x, pt.y)));
      g.stroke();
    }

    g.strokeStyle = p.ninja;
    g.lineWidth = 2;
    g.beginPath();
    // No ragdoll, só os ossos que ainda estão ligados.
    const bones = a.ragdoll ? a.ragdoll.links.map(([x, y]) => [x, y] as const) : BONES;
    for (const [x, y] of bones) {
      if (x === HEAD) continue; // a cabeça é o círculo
      g.moveTo(j[x]![0], j[x]![1]);
      g.lineTo(j[y]![0], j[y]![1]);
    }
    g.stroke();
    g.fillStyle = p.ninja;
    circle(g, j[HEAD]![0], j[HEAD]![1], 3.3);
  }

  private drawTrail(fx: Efeitos): void {
    const g = this.ctx;
    g.fillStyle = withAlpha(this.palette.texto, 0.18);
    for (const [x, y] of fx.lastTrail) g.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
    g.fillStyle = withAlpha(this.palette.faixa, 0.45);
    for (const [x, y] of fx.trail) g.fillRect(x - 1, y - 1, 2, 2);
  }

  private drawHud(sim: Simulation, now: number): void {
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

    if (this.toast && now < this.toast.until) {
      g.textAlign = 'right';
      g.fillText(this.toast.text, VIEW_W - 8, BORDER / 2 + 1);
      g.textAlign = 'left';
    }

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
