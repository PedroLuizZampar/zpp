/**
 * Entrada de um quadro: 3 bits (esquerda, direita, pular).
 * Um replay é só a lista desses valores, um por quadro.
 */
export type FrameInput = number;

export const INPUT_LEFT = 1 << 0;
export const INPUT_RIGHT = 1 << 1;
export const INPUT_JUMP = 1 << 2;

export function packInput(left: boolean, right: boolean, jump: boolean): FrameInput {
  return (left ? INPUT_LEFT : 0) | (right ? INPUT_RIGHT : 0) | (jump ? INPUT_JUMP : 0);
}

export function unpackInput(input: FrameInput): { left: boolean; right: boolean; jump: boolean } {
  return {
    left: (input & INPUT_LEFT) !== 0,
    right: (input & INPUT_RIGHT) !== 0,
    jump: (input & INPUT_JUMP) !== 0,
  };
}
