import { Keyboard } from './app/keyboard';
import { FixedStep } from './core/loop';
import { parseLevel, type LevelData } from './core/level';
import { Simulation } from './core/sim';
import { GRAFITE } from './render/palette';
import { Renderer } from './render/renderer';
import mostruario from '../levels/mostruario.json';

const canvas = document.querySelector<HTMLCanvasElement>('#tela');
if (!canvas) throw new Error('canvas #tela não encontrado');

const level = parseLevel(mostruario as LevelData);
const sim = new Simulation(level);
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
    for (let i = 0; i < steps; i++) sim.step(keyboard.sample());
    renderer.draw(level, sim.state);
  }
  last = now;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
