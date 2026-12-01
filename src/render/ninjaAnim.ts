import { NinjaState, type Ninja } from '../core/physics/ninja';
import type { TileWorld } from '../core/physics/world';
import POSES from './poses.json';

/**
 * Animação do ninja de palito: 13 articulações, poses-chave nossas em JSON
 * (tools/poses/gerar.mjs), interpoladas pela velocidade; faixa da cabeça como
 * corda Verlet; ragdoll Verlet na morte. Tudo visual: nada volta para a
 * simulação, e a animação avança uma vez por passo simulado.
 */
export type Point = [number, number];
type PoseData = Point[];

export const JOINTS = 13;
export const HEAD = 0;
export const BONES = POSES.ossos as [number, number][];
const P = POSES as unknown as {
  parado: PoseData[];
  corrida: PoseData[];
  deslizar: PoseData[];
  subindo: PoseData[];
  caindo: PoseData[];
  parede: PoseData[];
  dancas: PoseData[][];
};
export const POSE_SETS = P;

/** Articulações onde os membros se soltam numa explosão (ombro e quadril). */
const LIMB_ROOTS: [number, number][] = [[2, 5], [2, 7], [4, 9], [4, 11], [0, 1]];

export function lerpPose(a: PoseData, b: PoseData, t: number): PoseData {
  return a.map(([x, y], i) => [x + (b[i]![0] - x) * t, y + (b[i]![1] - y) * t]);
}

/** Amostra um ciclo de poses numa fase contínua (1 unidade = uma pose). */
export function sampleCycle(poses: PoseData[], phase: number): PoseData {
  const n = poses.length;
  const f = ((phase % n) + n) % n;
  const i = Math.floor(f);
  return lerpPose(poses[i]!, poses[(i + 1) % n]!, f - i);
}

export interface PoseContext {
  state: NinjaState;
  /** Velocidade já no espaço local (positiva = para a frente). */
  vx: number;
  vy: number;
  runPhase: number;
  frame: number;
  dance: number;
  danceFrame: number;
}

/** A pose-alvo do estado atual, no espaço local (olhando para a direita). */
export function targetPose(c: PoseContext): PoseData {
  switch (c.state) {
    case NinjaState.Correndo:
      return sampleCycle(P.corrida, c.runPhase);
    case NinjaState.DeslizandoChao:
      return P.deslizar[0]!;
    case NinjaState.Pulando:
    case NinjaState.Caindo: {
      // De encolhido (subindo) a aberto (caindo), pela velocidade vertical.
      const t = Math.min(1, Math.max(0, (c.vy + 1.5) / 3.5));
      return lerpPose(P.subindo[0]!, P.caindo[0]!, t);
    }
    case NinjaState.DeslizandoParede:
      return sampleCycle(P.parede, c.frame / 10);
    case NinjaState.Comemorando:
      return sampleCycle(P.dancas[c.dance % P.dancas.length]!, c.danceFrame / 9);
    default:
      return lerpPose(P.parado[0]!, P.parado[1]!, (Math.sin(c.frame * 0.05) + 1) / 2);
  }
}

/** Gira a pose em volta da sola (0, 10): o corpo acompanha a rampa. */
export function tilt(pose: PoseData, angle: number): PoseData {
  if (!angle) return pose;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return pose.map(([x, y]) => {
    const dy = y - 10;
    return [x * c - dy * s, 10 + x * s + dy * c];
  });
}

interface Particle {
  x: number;
  y: number;
  px: number;
  py: number;
}

/** Corrente de pontos Verlet com distância fixa entre vizinhos. */
function satisfy(pts: Particle[], links: [number, number, number][], iterations: number): void {
  for (let k = 0; k < iterations; k++) {
    for (const [a, b, len] of links) {
      const p = pts[a]!;
      const q = pts[b]!;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 0.0001;
      const diff = (d - len) / d / 2;
      p.x += dx * diff;
      p.y += dy * diff;
      q.x -= dx * diff;
      q.y -= dy * diff;
    }
  }
}

/** Faixa da cabeça: 6 pontos, o primeiro preso ao nó atrás da cabeça. */
export class Headband {
  static readonly POINTS = 6;
  static readonly LINK = 2.3;
  readonly pts: Particle[] = [];
  private readonly links: [number, number, number][] = [];

  constructor(x: number, y: number) {
    for (let i = 0; i < Headband.POINTS; i++) {
      this.pts.push({ x: x - i * Headband.LINK, y, px: x - i * Headband.LINK, py: y });
      if (i) this.links.push([i - 1, i, Headband.LINK]);
    }
  }

  step(knotX: number, knotY: number, frame: number): void {
    const first = this.pts[0]!;
    first.x = first.px = knotX;
    first.y = first.py = knotY;
    for (let i = 1; i < this.pts.length; i++) {
      const p = this.pts[i]!;
      const vx = (p.x - p.px) * 0.9;
      const vy = (p.y - p.py) * 0.9;
      p.px = p.x;
      p.py = p.y;
      // Um pouco de gravidade e um tremular que não depende do movimento.
      p.x += vx;
      p.y += vy + 0.06 + Math.sin(frame * 0.35 + i) * 0.03;
    }
    // A corda é presa só no primeiro ponto: corrige de dentro para fora.
    for (let k = 0; k < 4; k++) {
      for (let i = 1; i < this.pts.length; i++) {
        const p = this.pts[i - 1]!;
        const q = this.pts[i]!;
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 0.0001;
        const f = (d - Headband.LINK) / d;
        q.x -= dx * f;
        q.y -= dy * f;
      }
    }
  }
}

/** Boneco solto: 13 partículas com restrições de distância nos ossos, colidindo com os tiles. */
export class Ragdoll {
  static readonly GRAVITY = 0.12;
  static readonly RADIUS = 1.5;
  readonly pts: Particle[];
  readonly links: [number, number, number][];
  /** Maior velocidade de batida neste passo (para o som). */
  hit = 0;

  constructor(joints: Point[], prev: Point[], broken = false) {
    this.pts = joints.map(([x, y], i) => ({ x, y, px: prev[i]![0], py: prev[i]![1] }));
    const cut = new Set(broken ? LIMB_ROOTS.map(([a, b]) => `${a}-${b}`) : []);
    this.links = BONES.filter(([a, b]) => !cut.has(`${a}-${b}`)).map(([a, b]) => {
      const dx = joints[b]![0] - joints[a]![0];
      const dy = joints[b]![1] - joints[a]![1];
      return [a, b, Math.sqrt(dx * dx + dy * dy)];
    });
  }

  /** Empurra cada articulação para longe de um ponto (explosão). */
  blast(x: number, y: number, strength: number): void {
    for (const [i, p] of this.pts.entries()) {
      const dx = p.x - x;
      const dy = p.y - y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const k = strength * (0.7 + 0.3 * Math.sin(i * 2.7));
      p.px -= (dx / d) * k;
      p.py -= (dy / d) * k + strength * 0.4;
    }
  }

  step(world: TileWorld): void {
    this.hit = 0;
    for (const p of this.pts) {
      const vx = (p.x - p.px) * 0.995;
      const vy = (p.y - p.py) * 0.995;
      p.px = p.x;
      p.py = p.y;
      // Varredura contra tunelamento, como as bolas e o ninja fazem.
      const t = world.sweepCircle(p.x, p.y, vx, vy + Ragdoll.GRAVITY, Ragdoll.RADIUS);
      p.x += vx * t;
      p.y += (vy + Ragdoll.GRAVITY) * t;
    }
    for (let k = 0; k < 3; k++) {
      satisfy(this.pts, this.links, 1);
      for (const p of this.pts) this.collide(world, p);
    }
  }

  private collide(world: TileWorld, p: Particle): void {
    const r = Ragdoll.RADIUS;
    for (let i = 0; i < 3; i++) {
      const c = world.closestPoint(p.x, p.y, r);
      if (c.side === 0) return;
      const dx = p.x - c.x;
      const dy = p.y - c.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const depen = r - dist * c.side;
      if (depen <= 0 || dist === 0) return;
      const nx = (dx / dist) * c.side;
      const ny = (dy / dist) * c.side;
      p.x += nx * depen;
      p.y += ny * depen;
      // Atrito e quique pequeno: some a velocidade contra a superfície.
      const vx = p.x - p.px;
      const vy = p.y - p.py;
      const vn = vx * nx + vy * ny;
      if (vn < 0) {
        this.hit = Math.max(this.hit, -vn);
        const tx = vx - vn * nx;
        const ty = vy - vn * ny;
        const nvx = tx * 0.8 - vn * nx * 0.25;
        const nvy = ty * 0.8 - vn * ny * 0.25;
        p.px = p.x - nvx;
        p.py = p.y - nvy;
      }
    }
  }

  get joints(): Point[] {
    return this.pts.map((p) => [p.x, p.y]);
  }
}

/** Estado de animação de um ninja vivo ou desmontado. */
export class NinjaAnimator {
  facing = 1;
  runPhase = 0;
  dance = 0;
  danceFrame = 0;
  /** Pose local suavizada (transições entre estados). */
  private local: PoseData = P.parado[0]!;
  /** Articulações no mundo, neste passo e no anterior. */
  joints: Point[] = [];
  private prevJoints: Point[] = [];
  band: Headband | null = null;
  ragdoll: Ragdoll | null = null;
  /** O ciclo de corrida passou por um apoio de pé neste passo (para o som de passo). */
  footstep = false;

  step(n: Ninja, frame: number, world: TileWorld): void {
    if (this.ragdoll) {
      this.ragdoll.step(world);
      this.prevJoints = this.joints;
      this.joints = this.ragdoll.joints;
      this.stepBand(frame);
      return;
    }
    if (n.state === NinjaState.DeslizandoParede) this.facing = -n.wallNormal || this.facing;
    else if (n.horInput) this.facing = n.horInput;
    else if (Math.abs(n.vx) > 0.2) this.facing = Math.sign(n.vx);

    this.footstep = false;
    if (n.state === NinjaState.Correndo) {
      // 12 poses por ciclo; a cadência sobe com a velocidade.
      const before = this.runPhase;
      this.runPhase += 0.25 + Math.abs(n.vx) * 0.32;
      if (Math.floor(before / 6) !== Math.floor(this.runPhase / 6)) this.footstep = true;
    }
    if (n.state === NinjaState.Comemorando) this.danceFrame++;
    else this.danceFrame = 0;

    const target = targetPose({
      state: n.state, vx: n.vx * this.facing, vy: n.vy, runPhase: this.runPhase,
      frame, dance: this.dance, danceFrame: this.danceFrame,
    });
    this.local = lerpPose(this.local, target, n.state === NinjaState.Correndo ? 0.6 : 0.4);

    let pose = this.local;
    if (!n.airborne) {
      // Acompanha metade da inclinação do chão.
      const angle = Math.atan2(n.floorNormX * this.facing, -n.floorNormY) * 0.5;
      pose = tilt(pose, angle);
    }
    this.prevJoints = this.joints.length ? this.joints : pose.map(([x, y]) => [n.x + x * this.facing, n.y + y]);
    this.joints = pose.map(([x, y]) => [n.x + x * this.facing, n.y + y]);
    this.stepBand(frame);
  }

  private stepBand(frame: number): void {
    const head = this.joints[HEAD]!;
    const neck = this.joints[1]!;
    // Nó atrás da cabeça: do lado oposto ao rosto.
    const facing = this.ragdoll ? Math.sign(head[0] - neck[0]) || this.facing : this.facing;
    const kx = head[0] - facing * 2.6;
    const ky = head[1] - 0.6;
    if (!this.band) this.band = new Headband(kx, ky);
    this.band.step(kx, ky, frame);
  }

  /** Desmonta o boneco, herdando a velocidade de cada articulação. */
  die(blastFrom?: Point): void {
    if (this.ragdoll || !this.joints.length) return;
    this.ragdoll = new Ragdoll(this.joints, this.prevJoints.length ? this.prevJoints : this.joints, !!blastFrom);
    if (blastFrom) this.ragdoll.blast(blastFrom[0], blastFrom[1], 3.2);
  }
}
