import type { FrameInput } from './input';
import type { Level } from './level';
import { entityPx } from './level';

/**
 * Núcleo da simulação: não conhece DOM, Canvas nem relógio. Recebe o input de
 * um quadro, avança exatamente um passo de 1/60 s e expõe o estado.
 *
 * F0: ainda sem física. O ninja fica parado no ponto de nascimento; a física
 * será portada na F1 e validada por traços do simulador de referência.
 */
export interface SimState {
  frame: number;
  input: FrameInput;
  ninja: { x: number; y: number };
}

export class Simulation {
  readonly state: SimState;
  /** Todos os inputs desde o início: isto é o replay. */
  readonly inputs: FrameInput[] = [];

  constructor(readonly level: Level) {
    const spawn = level.entidades.find((e) => e.t === 'ninja');
    const pos = spawn ? entityPx(spawn) : { x: 0, y: 0 };
    this.state = { frame: 0, input: 0, ninja: { ...pos } };
  }

  step(input: FrameInput): void {
    this.inputs.push(input);
    this.state.input = input;
    this.state.frame++;
  }
}
