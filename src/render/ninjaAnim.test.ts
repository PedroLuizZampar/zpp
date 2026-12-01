import { describe, expect, it } from 'vitest';
import { parseLevel, type LevelData } from '../core/level';
import { NinjaState } from '../core/physics/ninja';
import { Simulation } from '../core/sim';
import objetos from '../../levels/objetos.json';
import { BONES, Headband, JOINTS, POSE_SETS, Ragdoll, sampleCycle, targetPose, tilt, type Point } from './ninjaAnim';

const todas = (): Point[][] => [
  ...POSE_SETS.parado, ...POSE_SETS.corrida, ...POSE_SETS.deslizar, ...POSE_SETS.subindo,
  ...POSE_SETS.caindo, ...POSE_SETS.parede, ...POSE_SETS.dancas.flat(),
];
const len = (p: Point[], [a, b]: [number, number]) => Math.hypot(p[b]![0] - p[a]![0], p[b]![1] - p[a]![1]);

describe('poses do ninja', () => {
  it('toda pose tem 13 articulações e os ossos têm sempre o mesmo comprimento', () => {
    const ref = POSE_SETS.parado[0]!;
    for (const p of todas()) {
      expect(p).toHaveLength(JOINTS);
      for (const b of BONES) expect(len(p, b)).toBeCloseTo(len(ref, b), 1);
    }
  });

  it('ciclo de corrida com 12 poses e 6 dancinhas', () => {
    expect(POSE_SETS.corrida).toHaveLength(12);
    expect(POSE_SETS.dancas).toHaveLength(6);
  });

  it('o boneco cabe perto do círculo de colisão', () => {
    for (const p of todas()) for (const [x, y] of p) expect(Math.hypot(x, y)).toBeLessThan(17);
  });

  it('interpolação do ciclo é contínua na volta', () => {
    const a = sampleCycle(POSE_SETS.corrida, 11.999);
    const b = sampleCycle(POSE_SETS.corrida, 0);
    for (let i = 0; i < JOINTS; i++) expect(Math.hypot(a[i]![0] - b[i]![0], a[i]![1] - b[i]![1])).toBeLessThan(0.05);
  });

  it('cada estado tem pose', () => {
    for (const state of [0, 1, 2, 3, 4, 5, 8] as NinjaState[]) {
      const p = targetPose({ state, vx: 1, vy: 0, runPhase: 3.5, frame: 10, dance: 2, danceFrame: 5 });
      expect(p.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
    }
  });

  it('a inclinação gira em volta da sola', () => {
    const p = tilt([[0, 10], [0, 0]], Math.PI / 2);
    expect(p[0]![0]).toBeCloseTo(0);
    expect(p[0]![1]).toBeCloseTo(10);
    expect(p[1]![0]).toBeCloseTo(10);
  });
});

describe('ragdoll e faixa', () => {
  const sim = new Simulation(parseLevel(objetos as LevelData));

  it('o ragdoll cai, para no chão e mantém os ossos', () => {
    const pose = POSE_SETS.parado[0]!.map(([x, y]) => [60 + x, 400 + y] as Point);
    const r = new Ragdoll(pose, pose.map(([x, y]) => [x - 1, y + 0.5] as Point));
    for (let i = 0; i < 300; i++) r.step(sim.world);
    // O chão da fase objetos fica em y = 528 (topo da linha 22 do mundo).
    for (const [, y] of r.joints) expect(y).toBeLessThanOrEqual(528);
    for (const [a, b, l] of r.links) expect(Math.abs(len(r.joints, [a, b]) - l)).toBeLessThan(0.6);
    expect(Math.max(...r.joints.map(([, y]) => y))).toBeGreaterThan(520);
  });

  it('a explosão solta os membros', () => {
    const pose = POSE_SETS.parado[0]!.map(([x, y]) => [300 + x, 300 + y] as Point);
    const inteiro = new Ragdoll(pose, pose);
    const solto = new Ragdoll(pose, pose, true);
    expect(solto.links.length).toBeLessThan(inteiro.links.length);
  });

  it('a faixa mantém o comprimento dos elos', () => {
    const h = new Headband(100, 100);
    for (let f = 0; f < 120; f++) h.step(100 + f * 2, 100, f);
    for (let i = 1; i < Headband.POINTS; i++) {
      const p = h.pts[i - 1]!;
      const q = h.pts[i]!;
      expect(Math.hypot(q.x - p.x, q.y - p.y)).toBeCloseTo(Headband.LINK, 1);
    }
    // Arrastada para a direita, a ponta fica para trás.
    expect(h.pts[Headband.POINTS - 1]!.x).toBeLessThan(h.pts[0]!.x);
  });
});
