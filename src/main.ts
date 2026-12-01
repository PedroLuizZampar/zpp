import { Keyboard } from './app/keyboard';
import { FixedStep } from './core/loop';
import { parseLevel, type LevelData } from './core/level';
import { Simulation } from './core/sim';
import { GRAFITE } from './render/palette';
import { Renderer } from './render/renderer';
import inimigos from '../levels/inimigos.json';
import laboratorio from '../levels/laboratorio.json';
import mostruario from '../levels/mostruario.json';
import objetos from '../levels/objetos.json';

const canvas = document.querySelector<HTMLCanvasElement>('#tela');
if (!canvas) throw new Error('canvas #tela não encontrado');

// ?fase=inimigos, ?fase=laboratorio ou ?fase=mostruario abrem as outras fases de teste.
const FASES: Record<string, LevelData> = {
  objetos: objetos as LevelData,
  inimigos: inimigos as LevelData,
  mostruario: mostruario as LevelData,
  laboratorio: laboratorio as LevelData,
};
const nomeFase = new URLSearchParams(location.search).get('fase') ?? 'objetos';
const level = parseLevel(FASES[nomeFase] ?? FASES.objetos!);
let sim = new Simulation(level);
let deadFrames = 0;
const renderer = new Renderer(canvas, GRAFITE);
const keyboard = new Keyboard();
const loop = new FixedStep();

keyboard.attach(window);
renderer.fit();
renderer.setLevel(level);
window.addEventListener('resize', () => renderer.fit());

let last = performance.now();
let paused = false;

// Pausa automática quando a aba perde o foco; volta sem "pular" quadros.
document.addEventListener('visibilitychange', () => {
  paused = document.hidden;
  last = performance.now();
  loop.reset();
});

function frame(now: number): void {
  if (!paused) {
    const steps = loop.advance(now - last);
    for (let i = 0; i < steps; i++) {
      sim.step(keyboard.sample());
      // Reinício rápido: meio segundo depois de morrer (2 s depois de vencer).
      if (sim.ninja.alive) deadFrames = 0;
      else if (++deadFrames > (sim.won ? 120 : 30)) {
        sim = new Simulation(level);
        deadFrames = 0;
      }
    }
    renderer.draw(sim);
  }
  last = now;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
