/**
 * Paleta como sistema: toda paleta define os mesmos 12 tokens.
 * Regra de leitura: o que mata usa `perigo`, o que ajuda usa tons frios,
 * o ouro é o único amarelo da tela.
 */
export interface Palette {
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

export const GRAFITE: Palette = {
  fundo: '#1E2229',
  tile: '#3A414D',
  tileSombra: '#161A20',
  ninja: '#E8E4DA',
  faixa: '#C97B63',
  ouro: '#D9B45A',
  perigo: '#C2565A',
  drone: '#8C93A3',
  interruptor: '#7FA6C9',
  saida: '#9BBF8A',
  movel: '#6B7484',
  texto: '#D5D8DE',
};
