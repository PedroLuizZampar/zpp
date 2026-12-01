/**
 * Segmentos de colisão (retos e arcos) e testes de varredura de círculo.
 *
 * Atenção à ordem das operações em ponto flutuante: a física precisa
 * reproduzir os traços de referência bit a bit, então expressões como
 * `a / b * c` não devem ser "simplificadas". Use `x * x` em vez de `x ** 2`.
 */

export interface ClosestPoint {
  /** O ponto está do lado de dentro (sólido) do segmento? */
  backFacing: boolean;
  x: number;
  y: number;
}

export interface Segment {
  active: boolean;
  closestPoint(x: number, y: number): ClosestPoint;
  /** Fração do movimento (0 a 1) em que um círculo de raio `r` toca o segmento; 1 se não toca. */
  sweep(x: number, y: number, dx: number, dy: number, r: number): number;
}

export class LinearSegment implements Segment {
  active = true;

  constructor(
    readonly x1: number,
    readonly y1: number,
    readonly x2: number,
    readonly y2: number,
    /** Segmentos de tile são orientados; os de porta não. */
    readonly oriented = true,
  ) {}

  closestPoint(x: number, y: number): ClosestPoint {
    const px = this.x2 - this.x1;
    const py = this.y2 - this.y1;
    const dx = x - this.x1;
    const dy = y - this.y1;
    const lenSq = px * px + py * py;
    let u = (dx * px + dy * py) / lenSq;
    u = Math.max(u, 0);
    u = Math.min(u, 1);
    return {
      backFacing: dy * px - dx * py < 0 && this.oriented,
      x: this.x1 + u * px,
      y: this.y1 + u * py,
    };
  }

  sweep(x: number, y: number, dx: number, dy: number, r: number): number {
    return Math.min(
      sweepCircleVsPoint(x, y, dx, dy, this.x1, this.y1, r),
      sweepCircleVsPoint(x, y, dx, dy, this.x2, this.y2, r),
      sweepCircleVsLine(x, y, dx, dy, this.x1, this.y1, this.x2, this.y2, r),
    );
  }
}

export class ArcSegment implements Segment {
  active = true;
  readonly hx: number;
  readonly hy: number;
  readonly vx: number;
  readonly vy: number;

  constructor(
    readonly cx: number,
    readonly cy: number,
    readonly hor: number,
    readonly ver: number,
    readonly convex: boolean,
    readonly radius = 24,
  ) {
    // Pontas do arco: uma no eixo horizontal, outra no vertical.
    this.hx = cx + radius * hor;
    this.hy = cy;
    this.vx = cx;
    this.vy = cy + radius * ver;
  }

  closestPoint(x: number, y: number): ClosestPoint {
    const dx = x - this.cx;
    const dy = y - this.cy;
    if (dx * this.hor > 0 && dy * this.ver > 0) {
      const dist = Math.sqrt(dx * dx + dy * dy);
      return {
        backFacing: this.convex ? dist < this.radius : dist > this.radius,
        x: this.cx + (this.radius * dx) / dist,
        y: this.cy + (this.radius * dy) / dist,
      };
    }
    if (dx * this.hor > dy * this.ver) return { backFacing: false, x: this.hx, y: this.hy };
    return { backFacing: false, x: this.vx, y: this.vy };
  }

  sweep(x: number, y: number, dx: number, dy: number, r: number): number {
    return Math.min(
      sweepCircleVsPoint(x, y, dx, dy, this.hx, this.hy, r),
      sweepCircleVsPoint(x, y, dx, dy, this.vx, this.vy, r),
      sweepCircleVsArc(x, y, dx, dy, this.cx, this.cy, this.hor, this.ver, this.radius, r),
    );
  }
}

export function sweepCircleVsPoint(
  x: number, y: number, vx: number, vy: number, a: number, b: number, r: number,
): number {
  const dx = x - a;
  const dy = y - b;
  const distSq = dx * dx + dy * dy;
  const velSq = vx * vx + vy * vy;
  const dot = dx * vx + dy * vy;
  if (distSq - r * r > 0) {
    const radicand = dot * dot - velSq * (distSq - r * r);
    if (velSq > 0.0001 && dot < 0 && radicand >= 0) return (-dot - Math.sqrt(radicand)) / velSq;
    return 1;
  }
  return 0;
}

export function sweepCircleVsLine(
  x: number, y: number, dx: number, dy: number,
  a1: number, b1: number, a2: number, b2: number, r: number,
): number {
  const wx = a2 - a1;
  const wy = b2 - b1;
  const len = Math.sqrt(wx * wx + wy * wy);
  const nx = wx / len;
  const ny = wy / len;
  const normalProj = (x - a1) * ny - (y - b1) * nx;
  const horProj = (x - a1) * nx + (y - b1) * ny;
  if (Math.abs(normalProj) >= r) {
    const dir = dx * ny - dy * nx;
    if (dir * normalProj < 0) {
      const t = Math.min((Math.abs(normalProj) - r) / Math.abs(dir), 1);
      const horProj2 = horProj + t * (dx * nx + dy * ny);
      if (horProj2 >= 0 && horProj2 <= len) return t;
    }
  } else if (horProj >= 0 && horProj <= len) {
    return 0;
  }
  return 1;
}

/** Supõe que o raio do círculo é menor que o do arco. */
export function sweepCircleVsArc(
  x: number, y: number, vx: number, vy: number,
  a: number, b: number, hor: number, ver: number, arcR: number, r: number,
): number {
  const dx = x - a;
  const dy = y - b;
  const distSq = dx * dx + dy * dy;
  const velSq = vx * vx + vy * vy;
  const dot = dx * vx + dy * vy;
  const r1 = arcR + r;
  const r2 = arcR - r;
  let t = 1;
  if (distSq > r1 * r1) {
    const radicand = dot * dot - velSq * (distSq - r1 * r1);
    if (velSq > 0.0001 && dot < 0 && radicand >= 0) t = (-dot - Math.sqrt(radicand)) / velSq;
  } else if (distSq < r2 * r2) {
    const radicand = dot * dot - velSq * (distSq - r2 * r2);
    if (velSq > 0.0001) t = Math.min((-dot + Math.sqrt(radicand)) / velSq, 1);
  } else {
    t = 0;
  }
  if ((dx + t * vx) * hor > 0 && (dy + t * vy) * ver > 0) return t;
  return 1;
}
