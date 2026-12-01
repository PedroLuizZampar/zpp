import { CELL, GRID_COLS, GRID_ROWS, ROOM_H, ROOM_W } from '../core/constants';
import { unpackInput } from '../core/input';
import {
  BoostPad, BounceBlock, DoorBase, Exit, ExitSwitch, Gold, LaunchPad, Mine, OneWayPlatform, RegularDoor,
  SwitchDoor, type Entity,
} from '../core/entities/entities';
import { tileIndex, type Level } from '../core/level';
import { NinjaState } from '../core/physics/ninja';
import { START_TIME_FRAMES, type Simulation } from '../core/sim';
import { tileShape } from '../core/tiles';
import type { Palette } from './palette';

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
    } else if (e instanceof RegularDoor) {
      // A porta comum já foi desenhada.
    }
  }

  /** Provisório: círculo do tamanho da colisão + faixa. O boneco de palito vem depois. */
  private drawNinja(sim: Simulation): void {
    const g = this.ctx;
    const n = sim.ninja;
    const p = this.palette;
    const dead = n.state === NinjaState.Morto || n.state === NinjaState.Morrendo;
    g.fillStyle = dead ? p.perigo : p.ninja;
    circle(g, n.x, n.y, 10);
    if (dead) return;
    // A faixa aponta para trás do movimento.
    const facing = n.state === NinjaState.DeslizandoParede ? -n.wallNormal : n.vx < -0.01 ? -1 : 1;
    g.strokeStyle = p.faixa;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(n.x - facing * 4, n.y - 5);
    g.lineTo(n.x - facing * 14 - n.vx * 2, n.y - 7 - n.vy * 2);
    g.stroke();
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
