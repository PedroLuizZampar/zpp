import { ENTITY_UNIT, STEP_HZ } from './constants';
import { EntityGrid, ExitSwitch, Gold, TYPE, type Entity, type EntityHost } from './entities/entities';
import type { DeathBall } from './entities/enemies';
import { createEntities } from './entities/factory';
import { INPUT_JUMP, INPUT_LEFT, INPUT_RIGHT, type FrameInput } from './input';
import type { Level } from './level';
import { Ninja, NinjaState } from './physics/ninja';
import { TileWorld } from './physics/world';

/** Cronômetro: 90 s por episódio, cada ouro soma 2 s. */
export const START_TIME_FRAMES = 90 * STEP_HZ;
export const GOLD_BONUS_FRAMES = 2 * STEP_HZ;

/**
 * Núcleo da simulação: não conhece DOM, Canvas nem relógio. Recebe o input de
 * um quadro, avança exatamente um passo de 1/60 s e expõe o estado.
 *
 * Coordenadas do mundo contam a partir do canto da borda (a borda sólida
 * ocupa a primeira célula em cada lado).
 */
export class Simulation implements EntityHost {
  readonly world: TileWorld;
  readonly grid = new EntityGrid();
  readonly entities: Entity[];
  readonly deathBalls: DeathBall[];
  readonly ninja: Ninja;
  frame = 0;
  input: FrameInput = 0;
  goldCollected = 0;
  /** Quadros restantes no cronômetro. */
  timeLeft: number;
  /** Todos os inputs desde o início: isto é o replay. */
  readonly inputs: FrameInput[] = [];

  constructor(
    readonly level: Level,
    options: { spawn?: { x: number; y: number }; timeLeft?: number } = {},
  ) {
    this.world = new TileWorld(level);
    const spawn = options.spawn ?? level.entidades.find((e) => e.t === 'ninja') ?? { x: 0, y: 0 };
    this.ninja = new Ninja(spawn.x * ENTITY_UNIT, spawn.y * ENTITY_UNIT);
    this.entities = createEntities(level.entidades, this.world, this.grid);
    this.deathBalls = this.entities.filter((e): e is DeathBall => e.type === TYPE.deathBall);
    this.timeLeft = options.timeLeft ?? START_TIME_FRAMES;
  }

  get won(): boolean {
    return this.ninja.state === NinjaState.Comemorando;
  }

  get goldTotal(): number {
    return this.entities.filter((e) => e instanceof Gold).length;
  }

  get exitOpen(): boolean {
    return this.entities.some((e) => e instanceof ExitSwitch && e.collected);
  }

  collectGold(): void {
    this.goldCollected++;
    this.timeLeft += GOLD_BONUS_FRAMES;
  }

  step(input: FrameInput): void {
    this.frame++;
    this.input = input;
    this.inputs.push(input);
    const n = this.ninja;
    // Esquerda e direita juntas valem esquerda.
    n.horInput = input & INPUT_LEFT ? -1 : input & INPUT_RIGHT ? 1 : 0;
    n.jumpInput = (input & INPUT_JUMP) !== 0;

    // Ordem do quadro: entidades móveis se movem, depois as "pensantes" decidem.
    for (const e of this.entities) if (e.movable && e.active) e.move!(this);
    for (const e of this.entities) if (e.thinkable && e.active) e.think!(this);

    if (n.state !== NinjaState.Desativado) {
      if (n.state !== NinjaState.Morto) {
        n.integrate();
        n.preCollision();
        for (let i = 0; i < 4; i++) {
          n.collideVsObjects(this);
          n.collideVsTiles(this.world);
        }
        n.postCollision(this);
      }
      n.think();
    }

    // O cronômetro só corre enquanto a fase está em jogo.
    if (n.alive) {
      this.timeLeft--;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        n.kill('tempo');
      }
    }
  }
}
