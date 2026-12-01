/**
 * Os 34 formatos de tile (0 vazio + 33 sólidos), descritos como polígonos em
 * coordenadas de célula (0 a 1, y para baixo). Esta descrição serve para
 * DESENHAR e validar o editor. A colisão usa physics/tileGeometry.ts, que
 * descreve os mesmos formatos como segmentos (retos, diagonais e arcos de raio 24).
 */
export type Point = readonly [number, number];
export type Polygon = readonly Point[];

export type TileFamily =
  | 'vazio'
  | 'cheio'
  | 'meio'
  | 'rampa45'
  | 'lua'
  | 'tubo'
  | 'suaveBaixa'
  | 'suaveAlta'
  | 'ingremeBaixa'
  | 'ingremeAlta';

export interface TileShape {
  id: number;
  family: TileFamily;
  /** Variante dentro da família (0 a 3). */
  variant: number;
  /** Polígono sólido; vazio para o tile 0. */
  polygon: Polygon;
}

export const TILE_COUNT = 34;
const ARC_STEPS = 24;

/** Gira 90° no sentido horário em torno do centro da célula, n vezes. */
function rotate(p: Polygon, n: number): Polygon {
  let out = p;
  for (let i = 0; i < n; i++) out = out.map(([x, y]) => [1 - y, x] as const);
  return out;
}

/**
 * Leva a forma do canto superior esquerdo para o canto da variante:
 * 0 superior-esquerdo, 1 superior-direito, 2 inferior-direito, 3 inferior-esquerdo.
 */
function mirror(p: Polygon, v: number): Polygon {
  const fx = v === 1 || v === 2;
  const fy = v === 2 || v === 3;
  const out = p.map(([x, y]) => [fx ? 1 - x : x, fy ? 1 - y : y] as const);
  // Um espelho simples inverte o sentido do polígono; reverte para manter a ordem.
  return fx !== fy ? out.slice().reverse() : out;
}

/** Quarto de círculo de raio 1 centrado no canto (0,0), do eixo x ao eixo y. */
function quarterArc(): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i <= ARC_STEPS; i++) {
    const a = (i / ARC_STEPS) * (Math.PI / 2);
    pts.push([Math.cos(a), Math.sin(a)]);
  }
  return pts;
}

// Formas-base, todas com a parte sólida encostada no canto superior esquerdo.
const FULL: Polygon = [[0, 0], [1, 0], [1, 1], [0, 1]];
const HALF_TOP: Polygon = [[0, 0], [1, 0], [1, 0.5], [0, 0.5]];
const SLOPE45: Polygon = [[0, 0], [1, 0], [0, 1]];
/** Convexo: o arco é a borda externa de um quarto de disco. */
const MOON: Polygon = [[0, 0], ...quarterArc()];
/** Côncavo: célula cheia menos um quarto de disco centrado no canto oposto. */
const PIPE: Polygon = [
  [0, 0],
  ...quarterArc()
    .map(([x, y]) => [1 - x, 1 - y] as const)
    .reverse(),
];
const MILD_LOW: Polygon = [[0, 0], [1, 0], [0, 0.5]];
const MILD_HIGH: Polygon = [[0, 0], [1, 0], [1, 0.5], [0, 1]];
const STEEP_LOW: Polygon = [[0, 0], [0.5, 0], [0, 1]];
const STEEP_HIGH: Polygon = [[0, 0], [1, 0], [0.5, 1], [0, 1]];

function family(id: number): { family: TileFamily; variant: number } {
  if (id === 0) return { family: 'vazio', variant: 0 };
  if (id === 1) return { family: 'cheio', variant: 0 };
  const groups: TileFamily[] = [
    'meio', 'rampa45', 'lua', 'tubo', 'suaveBaixa', 'suaveAlta', 'ingremeBaixa', 'ingremeAlta',
  ];
  const g = Math.floor((id - 2) / 4);
  const fam = groups[g];
  if (fam === undefined) throw new RangeError(`tile inválido: ${id}`);
  return { family: fam, variant: (id - 2) % 4 };
}

function polygonFor(fam: TileFamily, v: number): Polygon {
  switch (fam) {
    case 'vazio': return [];
    case 'cheio': return FULL;
    // Meio tile: metade de cima, direita, baixo, esquerda (giro horário).
    case 'meio': return rotate(HALF_TOP, v);
    // Formas de canto: as 4 variantes são os 4 cantos.
    case 'rampa45': return mirror(SLOPE45, v);
    case 'lua': return mirror(MOON, v);
    case 'tubo': return mirror(PIPE, v);
    // Rampas 1:2 e 2:1 só espelham; girar uma suave a transformaria em íngreme.
    case 'suaveBaixa': return mirror(MILD_LOW, v);
    case 'suaveAlta': return mirror(MILD_HIGH, v);
    case 'ingremeBaixa': return mirror(STEEP_LOW, v);
    case 'ingremeAlta': return mirror(STEEP_HIGH, v);
  }
}

export const TILES: readonly TileShape[] = Array.from({ length: TILE_COUNT }, (_, id) => {
  const { family: fam, variant } = family(id);
  return { id, family: fam, variant, polygon: polygonFor(fam, variant) };
});

export function tileShape(id: number): TileShape {
  const t = TILES[id];
  if (!t) throw new RangeError(`tile inválido: ${id}`);
  return t;
}

/** Área com sinal (fórmula do laço); positiva = sentido horário com y para baixo. */
export function polygonArea(p: Polygon): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!;
    const b = p[(i + 1) % p.length]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}
