import { CELL, GRID_COLS, GRID_ROWS, ROOM_H, ROOM_W } from '../core/constants';
import { unpackInput } from '../core/input';
import { entityPx, tileIndex, type Level } from '../core/level';
import { NinjaState } from '../core/physics/ninja';
import type { Simulation } from '../core/sim';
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
    const p = this.palette;
    if (this.tileLayer) g.drawImage(this.tileLayer, 0, 0);

    // Coordenadas do mundo já contam a partir do canto da borda.
    for (const e of sim.level.entidades) {
      const { x, y } = entityPx(e);
      switch (e.t) {
        case 'ouro':
          g.fillStyle = p.ouro;
          g.fillRect(x - 6, y - 6, 12, 12);
          break;
        case 'interruptor':
          g.fillStyle = p.interruptor;
          circle(g, x, y, 6);
          break;
        case 'saida':
          g.fillStyle = p.saida;
          g.fillRect(x - 12, y - 12, 24, 24);
          g.fillStyle = p.fundo;
          g.fillRect(x - 1, y - 12, 2, 24);
          break;
      }
    }

    this.drawNinja(sim);
    this.drawHud(sim);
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
    const level = sim.level;
    const { left, right, jump } = unpackInput(sim.input);
    g.fillStyle = this.palette.texto;
    g.font = '12px ui-monospace, monospace';
    g.textBaseline = 'middle';
    const keys = `${left ? '◀' : '·'} ${jump ? '▲' : '·'} ${right ? '▶' : '·'}`;
    const estado = NinjaState[sim.ninja.state];
    g.fillText(`${level.nome}   quadro ${sim.frame}   ${keys}   ${estado}`, 8, BORDER / 2);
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
