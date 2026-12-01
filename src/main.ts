import { EventWatcher } from './app/eventos';
import { Keyboard } from './app/keyboard';
import { Motor } from './audio/motor';
import { intensidade } from './audio/sequenciador';
import { tocarEventos } from './audio/sfx';
import { FixedStep } from './core/loop';
import { parseLevel, type LevelData } from './core/level';
import { Simulation } from './core/sim';
import { Efeitos } from './render/efeitos';
import { PALETAS } from './render/palette';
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
let fx = new Efeitos(sim);
let deadFrames = 0;
const watcher = new EventWatcher();
const motor = new Motor();

// Preferências do jogador: só conveniência local, o jogo funciona sem elas.
function lerPref(chave: string): string | null {
  try {
    return localStorage.getItem(`zpp.${chave}`);
  } catch {
    return null;
  }
}
function gravarPref(chave: string, valor: string): void {
  try {
    localStorage.setItem(`zpp.${chave}`, valor);
  } catch {
    // sem armazenamento: segue sem lembrar
  }
}

let paleta = Math.max(0, PALETAS.findIndex((p) => p.nome === lerPref('paleta')));
let rastro = lerPref('rastro') === '1';
const renderer = new Renderer(canvas, PALETAS[paleta]!);
// O fundo da página acompanha a paleta.
const pintarPagina = () => (document.body.style.background = PALETAS[paleta]!.fundo);
pintarPagina();
const keyboard = new Keyboard();
const loop = new FixedStep();

keyboard.attach(window);
if (lerPref('musica') === '0') motor.toggleMusic();
if (lerPref('efeitos') === '0') motor.toggleSfx();

// Atalhos: P troca a paleta, M liga/desliga a música, N os efeitos, T o rastro.
window.addEventListener('keydown', (e) => {
  motor.start(); // o áudio só pode nascer num gesto do jogador
  const agora = performance.now();
  if (e.code === 'KeyP') {
    paleta = (paleta + 1) % PALETAS.length;
    renderer.setPalette(PALETAS[paleta]!);
    pintarPagina();
    gravarPref('paleta', PALETAS[paleta]!.nome);
    renderer.showToast(`paleta ${PALETAS[paleta]!.nome}`, agora);
  } else if (e.code === 'KeyM') {
    const on = motor.toggleMusic();
    gravarPref('musica', on ? '1' : '0');
    renderer.showToast(on ? 'música ligada' : 'música desligada', agora);
  } else if (e.code === 'KeyN') {
    const on = motor.toggleSfx();
    gravarPref('efeitos', on ? '1' : '0');
    renderer.showToast(on ? 'efeitos ligados' : 'efeitos desligados', agora);
  } else if (e.code === 'KeyT') {
    rastro = !rastro;
    gravarPref('rastro', rastro ? '1' : '0');
    renderer.showToast(rastro ? 'rastro ligado' : 'rastro desligado', agora);
  }
});
renderer.fit();
renderer.setLevel(level);
window.addEventListener('resize', () => renderer.fit());

let last = performance.now();
let paused = false;

// Pausa automática quando a aba perde o foco; volta sem "pular" quadros.
document.addEventListener('visibilitychange', () => {
  paused = document.hidden;
  motor.setPaused(paused);
  last = performance.now();
  loop.reset();
});

function frame(now: number): void {
  if (!paused) {
    const steps = loop.advance(now - last);
    for (let i = 0; i < steps; i++) {
      sim.step(keyboard.sample());
      const events = watcher.observe(sim);
      fx.step(events);
      tocarEventos(motor, events, sim, fx);
      motor.intensidade = intensidade(sim.timeLeft / 60);
      // Reinício rápido: 0,75 s depois de morrer (o ragdoll aparece), 2 s depois de vencer.
      if (sim.ninja.alive) deadFrames = 0;
      else if (++deadFrames > (sim.won ? 120 : 45)) {
        const trail = fx.trail;
        sim = new Simulation(level);
        fx = new Efeitos(sim);
        fx.lastTrail = trail;
        deadFrames = 0;
      }
    }
    renderer.draw(sim, fx, { trail: rastro, now });
  }
  last = now;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
