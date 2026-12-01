import { describe, expect, it } from 'vitest';
import { NinjaState } from '../core/physics/ninja';
import { groundPose, poseFor, poseSegments } from './stickNinja';

const ESTADOS = [
  NinjaState.Parado, NinjaState.Correndo, NinjaState.DeslizandoChao, NinjaState.Pulando,
  NinjaState.Caindo, NinjaState.DeslizandoParede, NinjaState.Comemorando,
];

describe('ninja de palito', () => {
  it('toda pose tem 9 segmentos finitos dentro do círculo de colisão (com folga)', () => {
    for (const state of ESTADOS) {
      for (const phase of [0, 1, 2.5, 4]) {
        const pose = poseFor({ state, vx: 2, vy: -1, phase, frame: 17, floorNormX: 0 });
        const segs = poseSegments(pose);
        expect(segs).toHaveLength(9);
        for (const [a, b] of segs) {
          for (const v of [...a, ...b]) {
            expect(Number.isFinite(v)).toBe(true);
            expect(Math.abs(v)).toBeLessThan(16);
          }
        }
      }
    }
  });

  it('no chão, nenhum pé passa da sola (y = 10)', () => {
    for (let phase = 0; phase < 7; phase += 0.5) {
      const pose = groundPose(poseFor({ state: NinjaState.Correndo, vx: 3.3, vy: 0, phase, frame: 0, floorNormX: 0 }));
      for (const [, foot] of pose.legs) expect(foot[1]).toBeLessThanOrEqual(10 + 1e-9);
    }
  });
});
