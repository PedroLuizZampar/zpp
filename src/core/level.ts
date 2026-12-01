import { GRID_COLS, GRID_ROWS, ENTITY_UNIT } from './constants';
import { TILE_COUNT } from './tiles';

/**
 * Formato de fase em JSON.
 * - `tiles`: 23 linhas de 42 caracteres; cada caractere é o ID do tile em base 36
 *   (0–9 e depois a–x, ou seja 0 a 33).
 * - `materiais`: opcional, "coluna,linha" → material da célula.
 * - `entidades`: posições em unidades de 6 px (4 por célula).
 */
export type Material = 'normal' | 'gelo' | 'quebradico' | 'pegajoso';

export interface EntityDef {
  t: string;
  x: number;
  y: number;
  [extra: string]: unknown;
}

export interface LevelData {
  nome: string;
  tiles: string[];
  materiais?: Record<string, Material>;
  entidades: EntityDef[];
}

export interface Level {
  nome: string;
  /** IDs de tile, linha a linha (GRID_COLS × GRID_ROWS). */
  tiles: Uint8Array;
  materiais: Map<number, Material>;
  entidades: EntityDef[];
}

export function tileIndex(col: number, row: number): number {
  return row * GRID_COLS + col;
}

export function parseLevel(data: LevelData): Level {
  if (data.tiles.length !== GRID_ROWS) {
    throw new Error(`a fase precisa de ${GRID_ROWS} linhas de tiles, veio ${data.tiles.length}`);
  }
  const tiles = new Uint8Array(GRID_COLS * GRID_ROWS);
  data.tiles.forEach((line, row) => {
    if (line.length !== GRID_COLS) {
      throw new Error(`linha ${row}: precisa de ${GRID_COLS} colunas, veio ${line.length}`);
    }
    for (let col = 0; col < GRID_COLS; col++) {
      const id = parseInt(line[col]!, 36);
      if (Number.isNaN(id) || id >= TILE_COUNT) {
        throw new Error(`linha ${row}, coluna ${col}: tile inválido "${line[col]}"`);
      }
      tiles[tileIndex(col, row)] = id;
    }
  });

  const materiais = new Map<number, Material>();
  for (const [key, mat] of Object.entries(data.materiais ?? {})) {
    const [c, r] = key.split(',').map(Number);
    if (c === undefined || r === undefined || !(c >= 0 && c < GRID_COLS && r >= 0 && r < GRID_ROWS)) {
      throw new Error(`material fora da grade: "${key}"`);
    }
    materiais.set(tileIndex(c, r), mat);
  }

  return { nome: data.nome, tiles, materiais, entidades: data.entidades };
}

export function serializeLevel(level: Level): LevelData {
  const tiles: string[] = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    let line = '';
    for (let col = 0; col < GRID_COLS; col++) line += level.tiles[tileIndex(col, row)]!.toString(36);
    tiles.push(line);
  }
  const materiais: Record<string, Material> = {};
  for (const [i, mat] of level.materiais) materiais[`${i % GRID_COLS},${Math.floor(i / GRID_COLS)}`] = mat;
  return { nome: level.nome, tiles, materiais, entidades: level.entidades };
}

/** Converte posição de entidade (unidades de 6 px) para pixels da área jogável. */
export function entityPx(e: EntityDef): { x: number; y: number } {
  return { x: e.x * ENTITY_UNIT, y: e.y * ENTITY_UNIT };
}
