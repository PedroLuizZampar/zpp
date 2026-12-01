import ameixa from './paletas/ameixa.json';
import grafite from './paletas/grafite.json';
import musgo from './paletas/musgo.json';
import papel from './paletas/papel.json';

/**
 * Paleta como sistema: toda paleta define os mesmos 12 tokens, num arquivo
 * JSON em paletas/. Regra de leitura: o que mata usa `perigo`, o que ajuda usa
 * tons frios, o ouro é o único amarelo da tela. Toda paleta passa pelo teste
 * de contraste em palette.test.ts.
 */
export interface Palette {
  nome: string;
  fundo: string;
  tile: string;
  tileSombra: string;
  ninja: string;
  faixa: string;
  ouro: string;
  perigo: string;
  drone: string;
  interruptor: string;
  saida: string;
  movel: string;
  texto: string;
}

export const PALETAS: readonly Palette[] = [grafite, papel, musgo, ameixa];
export const GRAFITE: Palette = grafite;

/** Luminância relativa (WCAG) de uma cor #RRGGBB. */
export function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razão de contraste (WCAG), de 1 a 21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/** Cor com transparência, para efeitos (a paleta só tem cores opacas). */
export function withAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
