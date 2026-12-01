import type { Palette } from './palette';

/**
 * Partículas chapadas (quadrados e triângulos, sem brilho). Só visual: o
 * gerador de números é próprio e não toca na simulação.
 */
type Token = keyof Omit<Palette, 'nome'>;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  size: number;
  life: number;
  max: number;
  tri: boolean;
  cor: Token;
  gravity: number;
}

export class Particles {
  readonly list: Particle[] = [];
  private seed = 1;

  private rand(): number {
    // xorshift: barato e determinístico.
    let s = this.seed;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.seed = s >>> 0 || 1;
    return this.seed / 4294967296;
  }

  burst(
    x: number, y: number, count: number,
    o: { cor: Token; speed: number; size: number; life: number; tri?: boolean; gravity?: number; up?: number; spread?: number },
  ): void {
    for (let i = 0; i < count; i++) {
      const a = o.spread !== undefined ? -Math.PI / 2 + (this.rand() - 0.5) * o.spread : this.rand() * Math.PI * 2;
      const v = o.speed * (0.4 + this.rand() * 0.6);
      const life = Math.round(o.life * (0.6 + this.rand() * 0.4));
      this.list.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (o.up ?? 0),
        rot: this.rand() * Math.PI, vr: (this.rand() - 0.5) * 0.4,
        size: o.size * (0.6 + this.rand() * 0.6), life, max: life,
        tri: o.tri ?? this.rand() < 0.5, cor: o.cor, gravity: o.gravity ?? 0.08,
      });
    }
  }

  step(): void {
    for (const p of this.list) {
      p.vy += p.gravity;
      p.vx *= 0.97;
      p.vy *= 0.97;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      p.life--;
    }
    for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i]!.life <= 0) this.list.splice(i, 1);
  }

  clear(): void {
    this.list.length = 0;
  }

  draw(g: CanvasRenderingContext2D, palette: Palette): void {
    for (const p of this.list) {
      // Encolhe no fim da vida em vez de desbotar (cor sempre chapada).
      const s = p.size * Math.min(1, p.life / (p.max * 0.5));
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      g.fillStyle = palette[p.cor];
      if (p.tri) {
        g.beginPath();
        g.moveTo(0, -s);
        g.lineTo(s * 0.87, s * 0.5);
        g.lineTo(-s * 0.87, s * 0.5);
        g.closePath();
        g.fill();
      } else {
        g.fillRect(-s / 2, -s / 2, s, s);
      }
      g.restore();
    }
  }
}
