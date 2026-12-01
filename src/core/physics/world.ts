import { CELL, GRID_COLS, GRID_ROWS } from '../constants';
import { tileIndex, type Level } from '../level';
import { ArcSegment, LinearSegment, type Segment } from './segments';
import { arcOf, diagonalOf, gridEdges, orthoEdges } from './tileGeometry';

/**
 * Grade completa, com a borda: 44 × 25 células. As coordenadas do mundo
 * (ninja, entidades) contam a partir do canto da borda.
 */
export const WORLD_COLS = GRID_COLS + 2;
export const WORLD_ROWS = GRID_ROWS + 2;
/** Meias-células: 88 × 50. */
const HALF_COLS = WORLD_COLS * 2;
const HALF_ROWS = WORLD_ROWS * 2;

function clamp(n: number, a: number, b: number): number {
  return n < a ? a : n > b ? b : n;
}

function clampHalf(x: number, y: number): [number, number] {
  return [clamp(x, 0, HALF_COLS), clamp(y, 0, HALF_ROWS)];
}

/**
 * Segmentos de colisão de uma fase, guardados por célula.
 *
 * A ORDEM dos segmentos dentro de cada célula importa: quando dois pontos
 * empatam na busca do mais próximo, vence o primeiro. Ela é sempre: diagonal
 * ou arco do tile, depois os retos horizontais, depois os verticais, cada
 * grupo varrido coluna a coluna.
 */
export class TileWorld {
  /** IDs de tile da grade completa (a borda é sólida). */
  readonly tiles: Uint8Array;
  private readonly cells: Segment[][];
  /**
   * Bordas da grade de 12 px (para drones, thwumps, floorguards): de tile
   * (0 livre, 1 semissólida, 2 sólida) e de porta (quantas portas fechadas).
   */
  private readonly tileHorEdges = new Uint8Array(HALF_COLS * (HALF_ROWS + 1));
  private readonly tileVerEdges = new Uint8Array((HALF_COLS + 1) * HALF_ROWS);
  private readonly doorHorEdges = new Int16Array(HALF_COLS * (HALF_ROWS + 1));
  private readonly doorVerEdges = new Int16Array((HALF_COLS + 1) * HALF_ROWS);

  constructor(level: Level) {
    this.tiles = new Uint8Array(WORLD_COLS * WORLD_ROWS).fill(1);
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        this.tiles[this.cellIndex(col + 1, row + 1)] = level.tiles[tileIndex(col, row)]!;
      }
    }
    this.cells = Array.from({ length: WORLD_COLS * WORLD_ROWS }, () => []);

    // Somas das meias-bordas ortogonais. A moldura começa com a normal para dentro;
    // dois segmentos opostos na mesma posição se anulam (emenda entre tiles sólidos).
    const hor = new Int8Array(HALF_COLS * (HALF_ROWS + 1));
    const ver = new Int8Array((HALF_COLS + 1) * HALF_ROWS);
    const hi = (x: number, y: number) => x * (HALF_ROWS + 1) + y;
    const vi = (x: number, y: number) => x * HALF_ROWS + y;
    for (let x = 0; x < HALF_COLS; x++) {
      hor[hi(x, 0)] = 1;
      hor[hi(x, HALF_ROWS)] = -1;
    }
    for (let y = 0; y < HALF_ROWS; y++) {
      ver[vi(0, y)] = 1;
      ver[vi(HALF_COLS, y)] = -1;
    }

    // Bordas da grade: entre dois tiles, vale a do tile que tem borda ali; se
    // os dois têm, a borda fica no meio de sólido e some. (O simulador de
    // referência combina isso de forma dependente da ordem, o que deixa
    // drones atravessarem tetos e paredes à esquerda; aqui a regra é simétrica.)
    for (let x = 0; x < HALF_COLS; x++) {
      this.tileHorEdges[hi(x, 0)] = 1;
      this.tileHorEdges[hi(x, HALF_ROWS)] = 1;
    }
    for (let y = 0; y < HALF_ROWS; y++) {
      this.tileVerEdges[vi(0, y)] = 1;
      this.tileVerEdges[vi(HALF_COLS, y)] = 1;
    }
    const combine = (cur: number, v: number) => (cur === 0 ? v : v === 0 ? cur : 0);

    for (let cx = 0; cx < WORLD_COLS; cx++) {
      for (let cy = 0; cy < WORLD_ROWS; cy++) {
        const id = this.tiles[this.cellIndex(cx, cy)]!;
        const ge = gridEdges(id);
        for (let y = 0; y < 3; y++) {
          for (let x = 0; x < 2; x++) {
            const k = hi(2 * cx + x, 2 * cy + y);
            this.tileHorEdges[k] = combine(this.tileHorEdges[k]!, ge.hor[2 * y + x]!);
          }
        }
        for (let x = 0; x < 3; x++) {
          for (let y = 0; y < 2; y++) {
            const k = vi(2 * cx + x, 2 * cy + y);
            this.tileVerEdges[k] = combine(this.tileVerEdges[k]!, ge.ver[2 * x + y]!);
          }
        }
        const edges = orthoEdges(id);
        for (let y = 0; y < 3; y++) {
          for (let x = 0; x < 2; x++) hor[hi(2 * cx + x, 2 * cy + y)]! += edges.hor[2 * y + x]!;
        }
        for (let x = 0; x < 3; x++) {
          for (let y = 0; y < 2; y++) ver[vi(2 * cx + x, 2 * cy + y)]! += edges.ver[2 * x + y]!;
        }

        const left = cx * CELL;
        const top = cy * CELL;
        const diag = diagonalOf(id);
        if (diag) {
          this.cell(cx, cy).push(
            new LinearSegment(left + diag.p1[0], top + diag.p1[1], left + diag.p2[0], top + diag.p2[1]),
          );
        }
        const arc = arcOf(id);
        if (arc) {
          this.cell(cx, cy).push(
            new ArcSegment(left + arc.center[0], top + arc.center[1], arc.quadrant[0], arc.quadrant[1], arc.convex),
          );
        }
      }
    }

    const half = CELL / 2;
    for (let x = 0; x < HALF_COLS; x++) {
      for (let y = 0; y <= HALF_ROWS; y++) {
        const s = hor[hi(x, y)]!;
        if (!s) continue;
        // Normal para baixo (1): o segmento pertence à célula de cima.
        const cell = this.cell(Math.floor(x / 2), Math.floor((y - 0.1 * s) / 2));
        const [x1, x2] = s === -1 ? [half * x + half, half * x] : [half * x, half * x + half];
        cell.push(new LinearSegment(x1, half * y, x2, half * y));
      }
    }
    for (let x = 0; x <= HALF_COLS; x++) {
      for (let y = 0; y < HALF_ROWS; y++) {
        const s = ver[vi(x, y)]!;
        if (!s) continue;
        const cell = this.cell(Math.floor((x - 0.1 * s) / 2), Math.floor(y / 2));
        const [y1, y2] = s === -1 ? [half * y, half * y + half] : [half * y + half, half * y];
        cell.push(new LinearSegment(half * x, y1, half * x, y2));
      }
    }
  }

  /** Borda horizontal da grade de 12 px: (x, y) em meias-células. */
  tileHorEdge(x: number, y: number): number {
    const [cx, cy] = clampHalf(x, y);
    return cx < HALF_COLS ? this.tileHorEdges[cx * (HALF_ROWS + 1) + cy]! : 0;
  }

  /** Marca (+1) ou desmarca (-1) uma borda de porta. */
  addDoorEdge(vertical: boolean, x: number, y: number, delta: number): void {
    if (vertical) this.doorVerEdges[x * HALF_ROWS + y]! += delta;
    else this.doorHorEdges[x * (HALF_ROWS + 1) + y]! += delta;
  }

  private horBlocked(x: number, y: number): boolean {
    const [cx, cy] = clampHalf(x, y);
    if (cx >= HALF_COLS) return false;
    const k = cx * (HALF_ROWS + 1) + cy;
    return this.tileHorEdges[k] !== 0 || this.doorHorEdges[k] !== 0;
  }

  private verBlocked(x: number, y: number): boolean {
    const [cx, cy] = clampHalf(x, y);
    if (cy >= HALF_ROWS) return false;
    const k = cx * HALF_ROWS + cy;
    return this.tileVerEdges[k] !== 0 || this.doorVerEdges[k] !== 0;
  }

  /** Nenhuma borda horizontal entre as meias-células x1..x2 da linha y, na direção dir (±1)? */
  isEmptyRow(x1: number, x2: number, y: number, dir: number): boolean {
    if (dir !== 1 && dir !== -1) return false; // como na referência: sem direção, não está livre
    const edgeY = dir === 1 ? y + 1 : y;
    for (let x = x1; x <= x2; x++) if (this.horBlocked(x, edgeY)) return false;
    return true;
  }

  /** Nenhuma borda vertical entre as meias-células y1..y2 da coluna x, na direção dir (±1)? */
  isEmptyColumn(x: number, y1: number, y2: number, dir: number): boolean {
    if (dir !== 1 && dir !== -1) return false;
    const edgeX = dir === 1 ? x + 1 : x;
    for (let y = y1; y <= y2; y++) if (this.verBlocked(edgeX, y)) return false;
    return true;
  }

  /** Segmento extra (porta), sempre depois dos segmentos de tile da célula. */
  addSegment(cx: number, cy: number, segment: Segment): void {
    this.cell(cx, cy).push(segment);
  }

  private cellIndex(cx: number, cy: number): number {
    return cx * WORLD_ROWS + cy;
  }

  private cell(cx: number, cy: number): Segment[] {
    const cxx = clamp(cx, 0, WORLD_COLS - 1);
    const cyy = clamp(cy, 0, WORLD_ROWS - 1);
    return this.cells[this.cellIndex(cxx, cyy)]!;
  }

  /** Segmentos ativos das células que cobrem o retângulo, coluna a coluna. */
  segmentsIn(x1: number, y1: number, x2: number, y2: number): Segment[] {
    const cx1 = clamp(Math.floor(x1 / CELL), 0, WORLD_COLS - 1);
    const cy1 = clamp(Math.floor(y1 / CELL), 0, WORLD_ROWS - 1);
    const cx2 = clamp(Math.floor(x2 / CELL), 0, WORLD_COLS - 1);
    const cy2 = clamp(Math.floor(y2 / CELL), 0, WORLD_ROWS - 1);
    const out: Segment[] = [];
    for (let cx = cx1; cx <= cx2; cx++) {
      for (let cy = cy1; cy <= cy2; cy++) {
        for (const s of this.cells[this.cellIndex(cx, cy)]!) if (s.active) out.push(s);
      }
    }
    return out;
  }

  /** Menor fração do movimento em que o círculo toca algum segmento (1 = livre). */
  sweepCircle(x: number, y: number, dx: number, dy: number, r: number): number {
    const nx = x + dx;
    const ny = y + dy;
    const w = r + 1;
    const segments = this.segmentsIn(Math.min(x, nx) - w, Math.min(y, ny) - w, Math.max(x, nx) + w, Math.max(y, ny) + w);
    let best = 1;
    for (const s of segments) best = Math.min(s.sweep(x, y, dx, dy, r), best);
    return best;
  }

  /**
   * Ponto de segmento mais próximo. `side` é 0 se não há nenhum, 1 se o ponto
   * está do lado de fora, -1 se está do lado de dentro.
   */
  closestPoint(x: number, y: number, r: number): { side: number; x: number; y: number } {
    let best = 9999999;
    let side = 0;
    let px = 0;
    let py = 0;
    for (const s of this.segmentsIn(x - r, y - r, x + r, y + r)) {
      const c = s.closestPoint(x, y);
      let d = (x - c.x) * (x - c.x) + (y - c.y) * (y - c.y);
      // Prioriza colisões pelo lado certo quando há segmentos muito próximos.
      if (!c.backFacing) d -= 0.1;
      if (d < best) {
        best = d;
        px = c.x;
        py = c.y;
        side = c.backFacing ? -1 : 1;
      }
    }
    return { side, x: px, y: py };
  }
}
