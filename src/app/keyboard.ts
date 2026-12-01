import { packInput, type FrameInput } from '../core/input';

/**
 * Teclado: guarda as teclas pressionadas e entrega um snapshot por passo de
 * simulação, lido no INÍCIO do passo.
 * Esquerda: ← ou A · Direita: → ou D · Pular: Z, Espaço, ↑ ou W.
 */
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const JUMP = new Set(['KeyZ', 'Space', 'ArrowUp', 'KeyW']);

export class Keyboard {
  private readonly down = new Set<string>();

  attach(target: Window): void {
    target.addEventListener('keydown', (e) => {
      if (LEFT.has(e.code) || RIGHT.has(e.code) || JUMP.has(e.code)) e.preventDefault();
      this.down.add(e.code);
    });
    target.addEventListener('keyup', (e) => this.down.delete(e.code));
    // Ao perder o foco, solta tudo para o ninja não "grudar" num input.
    target.addEventListener('blur', () => this.down.clear());
  }

  sample(): FrameInput {
    const any = (keys: Set<string>) => [...keys].some((k) => this.down.has(k));
    return packInput(any(LEFT), any(RIGHT), any(JUMP));
  }
}
