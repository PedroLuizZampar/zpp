import { STEP_MS } from './constants';

/**
 * Acumulador de passo fixo. Recebe o tempo real decorrido e diz quantos
 * passos de 1/60 s a simulação deve dar, guardando a sobra para o próximo
 * quadro de tela. Assim a física é idêntica em 60, 120 ou 144 Hz.
 */
export class FixedStep {
  private acc = 0;

  /** Limite de passos por chamada, para não travar depois de uma pausa longa. */
  constructor(private readonly maxSteps = 5) {}

  advance(elapsedMs: number): number {
    this.acc += Math.max(0, elapsedMs);
    // O epsilon evita perder um passo por erro de arredondamento (ex.: 1,5 + 0,5).
    let steps = Math.floor(this.acc / STEP_MS + 1e-9);
    this.acc = Math.max(0, this.acc - steps * STEP_MS);
    if (steps > this.maxSteps) {
      steps = this.maxSteps;
      this.acc = 0;
    }
    return steps;
  }

  /** Fração do próximo passo já decorrida (0 a 1), para interpolar o desenho. */
  get alpha(): number {
    return this.acc / STEP_MS;
  }

  reset(): void {
    this.acc = 0;
  }
}
