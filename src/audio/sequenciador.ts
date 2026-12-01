import MUSICA from './musica.json';

/**
 * Sequenciador da trilha: puro, sem Web Audio. Diz quais notas tocam em cada
 * passo de 16 avos, dada a intensidade (0 calmo, 1 tempo acabando).
 */
export type Voz = 'pad' | 'baixo' | 'arpejo' | 'chimbal' | 'bumbo';

export interface Nota {
  voz: Voz;
  midi: number;
  /** Duração em passos. */
  passos: number;
  vel: number;
}

export interface Musica {
  bpm: number;
  passos: number;
  acordes: { baixo: number; notas: number[] }[];
  camadas: { voz: string; min: number; padrao: string }[];
}

export const TRILHA = MUSICA as Musica;

/** Duração de um passo (16 avos) em segundos. */
export function stepSeconds(m: Musica): number {
  return 60 / m.bpm / 4;
}

export function notasNoPasso(m: Musica, passo: number, intensidade: number): Nota[] {
  const compasso = Math.floor(passo / m.passos);
  const i = passo % m.passos;
  const acorde = m.acordes[compasso % m.acordes.length]!;
  const out: Nota[] = [];
  for (const c of m.camadas) {
    if (intensidade < c.min || c.padrao[i] !== 'x') continue;
    const voz = c.voz as Voz;
    switch (voz) {
      case 'pad':
        for (const midi of acorde.notas) out.push({ voz, midi, passos: m.passos, vel: 0.5 });
        break;
      case 'baixo':
        // Oitava acima nas batidas fracas.
        out.push({ voz, midi: acorde.baixo + (i % 8 === 0 ? 0 : 12), passos: 3, vel: i === 0 ? 1 : 0.7 });
        break;
      case 'arpejo': {
        const k = (i / 2 + compasso) % acorde.notas.length;
        out.push({ voz, midi: acorde.notas[k]! + 12, passos: 1, vel: 0.5 + 0.5 * intensidade });
        break;
      }
      default:
        out.push({ voz, midi: 0, passos: 1, vel: voz === 'bumbo' ? 1 : 0.4 + 0.3 * (i % 4 === 2 ? 1 : 0) });
    }
  }
  return out;
}

/** Intensidade pela fração de tempo restante: sobe nos últimos 60 s e mais forte nos últimos 15 s. */
export function intensidade(segundosRestantes: number): number {
  if (!Number.isFinite(segundosRestantes)) return 0;
  const base = 1 - Math.min(1, segundosRestantes / 60);
  return Math.min(1, base * 0.8 + (segundosRestantes < 15 ? 0.3 : 0));
}

export function midiHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}
