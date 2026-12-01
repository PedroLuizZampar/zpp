/** Grade jogável: 42 × 23 células de 24 px, cercada por uma borda sólida de uma célula. */
export const GRID_COLS = 42;
export const GRID_ROWS = 23;
export const CELL = 24;

/** Área jogável em pixels (1008 × 552). */
export const ROOM_W = GRID_COLS * CELL;
export const ROOM_H = GRID_ROWS * CELL;

/** Posições de entidade são salvas em unidades de 6 px (4 por célula). */
export const ENTITY_UNIT = 6;

/** A simulação roda a 60 Hz fixos. */
export const STEP_HZ = 60;
export const STEP_MS = 1000 / STEP_HZ;
