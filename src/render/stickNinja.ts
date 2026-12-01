import { NinjaState } from '../core/physics/ninja';

/**
 * Ninja de palito: poses próprias, geradas por código a partir do estado da
 * física (nada de dados de animação de outro jogo). Tudo aqui é visual: nada
 * volta para a simulação.
 *
 * Coordenadas relativas ao centro do círculo de colisão (raio 10), olhando
 * para a direita (+x); quem desenha espelha quando olha para a esquerda.
 */
export type Point = [number, number];

export interface Pose {
  head: Point;
  neck: Point;
  hip: Point;
  /** Joelho e pé de cada perna (trás, frente). */
  legs: [Point, Point][];
  /** Cotovelo e mão de cada braço (trás, frente). */
  arms: [Point, Point][];
}

export interface PoseInput {
  state: NinjaState;
  /** Velocidade já espelhada: positiva é "para a frente". */
  vx: number;
  vy: number;
  /** Fase do ciclo de corrida, em radianos. */
  phase: number;
  /** Quadro, para movimentos ociosos (respiração). */
  frame: number;
  /** Rampa sob os pés: inclinação do chão (normal x, já espelhada). */
  floorNormX: number;
}

const THIGH = 4.6;
const SHIN = 4.6;
const UPPER_ARM = 3.6;
const FOREARM = 3.6;
const FOOT_Y = 10;

/** Membro de dois segmentos: ângulos medidos a partir da vertical para baixo, positivo para a frente. */
function limb(origin: Point, a1: number, l1: number, a2: number, l2: number): [Point, Point] {
  const mid: Point = [origin[0] + Math.sin(a1) * l1, origin[1] + Math.cos(a1) * l1];
  const end: Point = [mid[0] + Math.sin(a2) * l2, mid[1] + Math.cos(a2) * l2];
  return [mid, end];
}

/** Tronco a partir do quadril, inclinado `lean` radianos para a frente. */
function torso(hip: Point, lean: number): { neck: Point; head: Point; shoulder: Point } {
  const len = 6.2;
  const neck: Point = [hip[0] + Math.sin(lean) * len, hip[1] - Math.cos(lean) * len];
  const head: Point = [neck[0] + Math.sin(lean) * 3.4, neck[1] - Math.cos(lean) * 3.4];
  const shoulder: Point = [hip[0] + Math.sin(lean) * (len - 0.8), hip[1] - Math.cos(lean) * (len - 0.8)];
  return { neck, head, shoulder };
}

export function poseFor(i: PoseInput): Pose {
  const speed = Math.min(1, Math.abs(i.vx) / 3.3);
  switch (i.state) {
    case NinjaState.Correndo: {
      const p = i.phase;
      const bob = Math.abs(Math.sin(p)) * 0.9;
      const hip: Point = [0, 1.6 - bob];
      const t = torso(hip, 0.12 + 0.3 * speed - i.floorNormX * 0.3);
      const legs = [0, Math.PI].map((off) => {
        const s = Math.sin(p + off);
        // Perna que vai para trás dobra mais o joelho (passada).
        const knee = 0.25 + Math.max(0, -Math.cos(p + off)) * 1.1 * (0.4 + speed);
        return limb(hip, s * 0.85 * (0.5 + speed), THIGH, s * 0.85 * (0.5 + speed) - knee, SHIN);
      }) as [Point, Point][];
      const arms = [Math.PI, 0].map((off) => {
        const s = Math.sin(p + off);
        return limb(t.shoulder, s * 0.9 * (0.4 + speed), UPPER_ARM, s * 0.9 * (0.4 + speed) + 1.3, FOREARM);
      }) as [Point, Point][];
      return { head: t.head, neck: t.neck, hip, legs, arms };
    }
    case NinjaState.DeslizandoChao: {
      // Derrapagem: corpo para trás, perna da frente esticada, mão de trás no ar.
      const hip: Point = [-1, 3];
      const t = torso(hip, -0.35);
      return {
        head: t.head, neck: t.neck, hip,
        legs: [limb(hip, -0.2, THIGH, 0.9, SHIN), limb(hip, 1.1, THIGH, 1.2, SHIN)],
        arms: [limb(t.shoulder, -1.6, UPPER_ARM, -1.9, FOREARM), limb(t.shoulder, 0.9, UPPER_ARM, 1.6, FOREARM)],
      };
    }
    case NinjaState.Pulando:
    case NinjaState.Caindo: {
      // Subindo: joelhos encolhidos. Caindo: pernas se abrem para o pouso, braços sobem.
      const up = Math.max(-1, Math.min(1, -i.vy / 2.5));
      const hip: Point = [0, 1.5];
      const t = torso(hip, 0.15 * speed + 0.05);
      const tuck = 0.6 + 0.8 * Math.max(0, up);
      const spread = 0.35 + 0.35 * Math.max(0, -up);
      const armUp = 1.9 + 0.9 * Math.max(0, -up);
      return {
        head: t.head, neck: t.neck, hip,
        legs: [limb(hip, -spread + tuck * 0.6, THIGH, -spread - tuck * 0.4, SHIN), limb(hip, spread + tuck, THIGH, spread - 0.2, SHIN)],
        arms: [limb(t.shoulder, -armUp, UPPER_ARM, -armUp - 0.4, FOREARM), limb(t.shoulder, armUp * 0.7, UPPER_ARM, armUp * 0.7 + 0.6, FOREARM)],
      };
    }
    case NinjaState.DeslizandoParede: {
      // Olhando para a parede (que fica à frente): mão e pé encostam nela.
      const hip: Point = [1, 2];
      const t = torso(hip, 0.1);
      return {
        head: t.head, neck: t.neck, hip,
        legs: [limb(hip, -0.15, THIGH, -0.05, SHIN), limb(hip, 1.5, THIGH, 0.55, SHIN)],
        arms: [limb(t.shoulder, -0.5, UPPER_ARM, 0.3, FOREARM), limb(t.shoulder, 2.2, UPPER_ARM, 2.0, FOREARM)],
      };
    }
    case NinjaState.Comemorando: {
      const wave = Math.sin(i.frame * 0.25) * 0.3;
      const hip: Point = [0, 1.4];
      const t = torso(hip, 0);
      return {
        head: t.head, neck: t.neck, hip,
        legs: [limb(hip, -0.25, THIGH, -0.2, SHIN), limb(hip, 0.25, THIGH, 0.2, SHIN)],
        arms: [limb(t.shoulder, -2.6 + wave, UPPER_ARM, -2.8 + wave, FOREARM), limb(t.shoulder, 2.6 - wave, UPPER_ARM, 2.8 - wave, FOREARM)],
      };
    }
    default: {
      // Parado: respiração lenta, peso numa perna.
      const breath = Math.sin(i.frame * 0.06) * 0.35;
      const hip: Point = [0, 1.4 + breath * 0.5];
      const t = torso(hip, 0.04 - i.floorNormX * 0.25);
      return {
        head: t.head, neck: t.neck, hip,
        legs: [limb(hip, -0.28, THIGH, -0.2, SHIN), limb(hip, 0.22, THIGH, 0.12, SHIN)],
        arms: [limb(t.shoulder, -0.25, UPPER_ARM, 0.15 + breath * 0.2, FOREARM), limb(t.shoulder, 0.3, UPPER_ARM, 0.6 + breath * 0.2, FOREARM)],
      };
    }
  }
}

/** Ajusta a pose para os pés não atravessarem o chão (só quando apoiado). */
export function groundPose(pose: Pose): Pose {
  const lowest = Math.max(...pose.legs.map(([, f]) => f[1]));
  const dy = FOOT_Y - lowest;
  if (dy >= 0) return pose;
  const sh = ([x, y]: Point): Point => [x, y + dy];
  return {
    head: sh(pose.head),
    neck: sh(pose.neck),
    hip: sh(pose.hip),
    legs: pose.legs.map(([k, f]) => [sh(k), sh(f)]),
    arms: pose.arms.map(([e, h]) => [sh(e), sh(h)]),
  };
}

/** Os segmentos do boneco, para desenhar ou para desmontar na morte. */
export function poseSegments(p: Pose): [Point, Point][] {
  const out: [Point, Point][] = [[p.hip, p.neck]];
  for (const [knee, foot] of p.legs) out.push([p.hip, knee], [knee, foot]);
  for (const [elbow, hand] of p.arms) out.push([lerp(p.neck, p.hip, 0.12), elbow], [elbow, hand]);
  return out;
}

function lerp(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
