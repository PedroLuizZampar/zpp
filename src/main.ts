import { Keyboard } from './app/keyboard';
import { FixedStep } from './core/loop';
import { parseLevel, type LevelData } from './core/level';
import { Simulation } from './core/sim';
import { GRAFITE } from './render/palette';
import { Renderer } from './render/renderer';
import laboratorio from '../levels/laboratorio.json';
import mostruario from '../levels/mostruario.json';

const canvas = document.querySelector<HTMLCanvasElement>('#tela');
if (!canvas) throw new Error('canvas #tela não encontrado');

// ?fase=laboratorio abre a fase de testes de física.
const FASES: Record<string, LevelData> = {
  mostruario: mostruario as LevelData,
  laboratorio: laboratorio as LevelData,
};
const nomeFase = new URLSearchParams(location.search).get('fase') ?? 'mostruario';
const level = parseLevel(FASES[nomeFase] ?? FASES.mostruario!);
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
      // Reinício rápido: meio segundo depois de morrer, volta ao começo.
      if (sim.ninja.alive) deadFrames = 0;
      else if (++deadFrames > 30) {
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
