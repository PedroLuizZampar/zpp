import { CELL } from '../constants';

/**
 * Geometria de colisão dos 34 tiles, em pixels dentro da célula (0 a 24, y para baixo).
 *
 * As famílias de canto (rampas, luas, tubos) têm 4 variantes na ordem
 * superior-esquerdo, superior-direito, inferior-direito, inferior-esquerdo:
 * a variante diz em qual canto fica a parte sólida.
 */
const C = CELL;
const H = CELL / 2;

export type Corner = 0 | 1 | 2 | 3;

export interface DiagDef {
  /** Segmento orientado: o lado vazio fica à esquerda de p1 → p2 (com y para baixo). */
  p1: readonly [number, number];
  p2: readonly [number, number];
}

export interface ArcDef {
  center: readonly [number, number];
  /** Quadrante do arco a partir do centro (±1, ±1). */
  quadrant: readonly [number, number];
  convex: boolean;
}

type CornerFamily = 'rampa45' | 'lua' | 'tubo' | 'suaveBaixa' | 'suaveAlta' | 'ingremeBaixa' | 'ingremeAlta';

/** Diagonais na variante superior-esquerda. */
const BASE_DIAG: Partial<Record<CornerFamily, DiagDef>> = {
  rampa45: { p1: [0, C], p2: [C, 0] },
  suaveBaixa: { p1: [0, H], p2: [C, 0] },
  suaveAlta: { p1: [0, C], p2: [C, H] },
  ingremeBaixa: { p1: [0, C], p2: [H, 0] },
  ingremeAlta: { p1: [H, C], p2: [C, 0] },
};

/** Sólido na variante superior-esquerda. */
const BASE_SOLID: Record<CornerFamily, (x: number, y: number) => boolean> = {
  rampa45: (x, y) => x + y < C,
  lua: (x, y) => x * x + y * y < C * C,
  tubo: (x, y) => (C - x) * (C - x) + (C - y) * (C - y) > C * C,
  suaveBaixa: (x, y) => y < H - x / 2,
  suaveAlta: (x, y) => y < C - x / 2,
  ingremeBaixa: (x, y) => x < H - y / 2,
  ingremeAlta: (x, y) => x < C - y / 2,
};

const CORNER_FAMILIES: CornerFamily[] = [
  'rampa45', 'lua', 'tubo', 'suaveBaixa', 'suaveAlta', 'ingremeBaixa', 'ingremeAlta',
];

function flips(corner: Corner): { fx: boolean; fy: boolean } {
  return { fx: corner === 1 || corner === 2, fy: corner === 2 || corner === 3 };
}

function toCorner(corner: Corner, x: number, y: number): [number, number] {
  const { fx, fy } = flips(corner);
  return [fx ? C - x : x, fy ? C - y : y];
}

function cornerOf(id: number): { family: CornerFamily; corner: Corner } | null {
  if (id < 6 || id > 33) return null;
  const family = CORNER_FAMILIES[Math.floor((id - 6) / 4)]!;
  return { family, corner: ((id - 6) % 4) as Corner };
}

/** O ponto (x, y) da célula está dentro da parte sólida do tile? */
export function isSolid(id: number, x: number, y: number): boolean {
  switch (id) {
    case 0: return false;
    case 1: return true;
    case 2: return y < H;
    case 3: return x > H;
    case 4: return y > H;
    case 5: return x < H;
  }
  const c = cornerOf(id);
  if (!c) return false;
  const [bx, by] = toCorner(c.corner, x, y);
  return BASE_SOLID[c.family](bx, by);
}

export function diagonalOf(id: number): DiagDef | null {
  const c = cornerOf(id);
  const base = c && BASE_DIAG[c.family];
  if (!c || !base) return null;
  const p1 = toCorner(c.corner, base.p1[0], base.p1[1]);
  const p2 = toCorner(c.corner, base.p2[0], base.p2[1]);
  // Um espelho simples inverte a orientação; troca as pontas para manter o lado vazio.
  const { fx, fy } = flips(c.corner);
  return fx !== fy ? { p1: p2, p2: p1 } : { p1, p2 };
}

export function arcOf(id: number): ArcDef | null {
  const c = cornerOf(id);
  if (!c || (c.family !== 'lua' && c.family !== 'tubo')) return null;
  const { fx, fy } = flips(c.corner);
  const sx = fx ? -1 : 1;
  const sy = fy ? -1 : 1;
  if (c.family === 'lua') {
    return { center: [fx ? C : 0, fy ? C : 0], quadrant: [sx, sy], convex: true };
  }
  return { center: [fx ? 0 : C, fy ? 0 : C], quadrant: [-sx, -sy], convex: false };
}

/**
 * Meias-bordas ortogonais de um tile: 6 horizontais (linhas y = 0, 12, 24; metade
 * esquerda e direita) e 6 verticais (colunas x = 0, 12, 24; metade de cima e de baixo).
 * Valor: 0 sem segmento, -1 normal para cima/esquerda, 1 normal para baixo/direita.
 */
export function orthoEdges(id: number): { hor: number[]; ver: number[] } {
  const e = 0.5;
  // Borda externa: vale o que há no meio da meia-borda.
  // Linha do meio: só é segmento se for fronteira em toda a extensão (onde uma
  // diagonal a cruza, os pontos discordam e não há segmento).
  const along = [1, 6, 11];
  const combine = (line: number, values: number[]) => {
    if (line !== 1) return values[1]!;
    return values.every((v) => v === values[0]) ? values[0]! : 0;
  };

  const hor: number[] = [];
  for (let row = 0; row < 3; row++) {
    for (let half = 0; half < 2; half++) {
      const y = 12 * row;
      hor.push(
        combine(
          row,
          along.map((t) => {
            const x = 12 * half + t;
            const above = row > 0 && isSolid(id, x, y - e);
            const below = row < 2 && isSolid(id, x, y + e);
            return (above ? 1 : 0) - (below ? 1 : 0);
          }),
        ),
      );
    }
  }
  const ver: number[] = [];
  for (let col = 0; col < 3; col++) {
    for (let half = 0; half < 2; half++) {
      const x = 12 * col;
      ver.push(
        combine(
          col,
          along.map((t) => {
            const y = 12 * half + t;
            const left = col > 0 && isSolid(id, x - e, y);
            const right = col < 2 && isSolid(id, x + e, y);
            return (left ? 1 : 0) - (right ? 1 : 0);
          }),
        ),
      );
    }
  }
  return { hor, ver };
}

/** Cobertura de uma meia-célula (12 × 12): 'F' cheia, 'P' parcial, 'E' vazia. */
function halfCellCoverage(id: number, hx: number, hy: number): 'F' | 'P' | 'E' {
  let solid = 0;
  const n = 6;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (isSolid(id, hx * 12 + 1 + 2 * i, hy * 12 + 1 + 2 * j)) solid++;
    }
  }
  return solid === n * n ? 'F' : solid === 0 ? 'E' : 'P';
}

/**
 * Bordas da grade de 12 px usadas por drones, thwumps e floorguards (não pela
 * colisão do ninja). Mesma ordem de orthoEdges. Valor: 0 livre, 1 semissólida
 * (rampa ou curva encosta na meia-célula), 2 sólida.
 */
export function gridEdges(id: number): { hor: number[]; ver: number[] } {
  const cov = (hx: number, hy: number) =>
    hx < 0 || hx > 1 || hy < 0 || hy > 1 ? 'E' : halfCellCoverage(id, hx, hy);
  // A meia-célula é sólida colada no meio da borda? (mesma regra dos segmentos retos)
  const stripFull = (pts: [number, number][]) => isSolid(id, pts[1]![0], pts[1]![1]);
  const edge = (a: string, b: string, stripA: boolean, stripB: boolean): number => {
    if (a === b && a !== 'P') return 0;
    if (a === 'E' || b === 'E') {
      const strip = a === 'E' ? stripB : stripA;
      return strip ? 2 : 1;
    }
    return 0;
  };
  const along = [1, 6, 11];
  const hor: number[] = [];
  for (let row = 0; row < 3; row++) {
    for (let half = 0; half < 2; half++) {
      const y = 12 * row;
      const xs = along.map((t) => 12 * half + t);
      hor.push(
        edge(
          cov(half, row - 1),
          cov(half, row),
          stripFull(xs.map((x) => [x, y - 0.5])),
          stripFull(xs.map((x) => [x, y + 0.5])),
        ),
      );
    }
  }
  const ver: number[] = [];
  for (let col = 0; col < 3; col++) {
    for (let half = 0; half < 2; half++) {
      const x = 12 * col;
      const ys = along.map((t) => 12 * half + t);
      ver.push(
        edge(
          cov(col - 1, half),
          cov(col, half),
          stripFull(ys.map((y) => [x - 0.5, y])),
          stripFull(ys.map((y) => [x + 0.5, y])),
        ),
      );
    }
  }
  return { hor, ver };
}
