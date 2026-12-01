import { ENTITY_UNIT } from './constants';
import { INPUT_JUMP, INPUT_LEFT, INPUT_RIGHT, type FrameInput } from './input';
import type { Level } from './level';
import { Ninja } from './physics/ninja';
import { TileWorld } from './physics/world';

/**
 * Núcleo da simulação: não conhece DOM, Canvas nem relógio. Recebe o input de
 * um quadro, avança exatamente um passo de 1/60 s e expõe o estado.
 *
 * Coordenadas do mundo contam a partir do canto da borda (a borda sólida
 * ocupa a primeira célula em cada lado).
 */
export class Simulation {
  readonly world: TileWorld;
  readonly ninja: Ninja;
  frame = 0;
  input: FrameInput = 0;
  /** Todos os inputs desde o início: isto é o replay. */
  readonly inputs: FrameInput[] = [];

  constructor(
    readonly level: Level,
    spawnOverride?: { x: number; y: number },
  ) {
    this.world = new TileWorld(level);
    const spawn = spawnOverride ?? level.entidades.find((e) => e.t === 'ninja') ?? { x: 0, y: 0 };
    this.ninja = new Ninja(spawn.x * ENTITY_UNIT, spawn.y * ENTITY_UNIT);
  }

  step(input: FrameInput): void {
    this.frame++;
    this.input = input;
    this.inputs.push(input);
    // Esquerda e direita juntas valem esquerda.
    this.ninja.horInput = input & INPUT_LEFT ? -1 : input & INPUT_RIGHT ? 1 : 0;
    this.ninja.jumpInput = (input & INPUT_JUMP) !== 0;
    this.ninja.step(this.world);
  }
}
