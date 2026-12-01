// Gera src/render/poses.json: as poses-chave do ninja de palito do Z++.
// As poses são nossas, descritas por ângulos de cada membro; este script só
// as converte em coordenadas das 13 articulações. Rode com:
//   node tools/poses/gerar.mjs
import { writeFileSync } from 'node:fs';

// Articulações (olhando para a direita, centro do círculo de colisão em 0,0, pés em y = 10):
// 0 cabeça, 1 pescoço, 2 ombro, 3 cintura, 4 quadril,
// 5 cotovelo de trás, 6 mão de trás, 7 cotovelo da frente, 8 mão da frente,
// 9 joelho de trás, 10 pé de trás, 11 joelho da frente, 12 pé da frente.
const L = { cabeca: 3.4, pescoco: 1.0, peito: 2.8, barriga: 2.6, braco: 3.6, antebraco: 3.6, coxa: 4.6, canela: 4.6 };
const r = (n) => Math.round(n * 100) / 100;

/** Ângulos a partir da vertical para baixo, positivo para a frente (radianos). */
function pose({ quadril = [0, 1.4], inclina = 0, curva = 0, cabeca = 0, bracos, pernas }) {
  const [hx, hy] = quadril;
  const up = (x, y, a, l) => [x + Math.sin(a) * l, y - Math.cos(a) * l];
  const down = (x, y, a, l) => [x + Math.sin(a) * l, y + Math.cos(a) * l];
  const cintura = up(hx, hy, inclina, L.barriga);
  const ombro = up(...cintura, inclina + curva, L.peito);
  const pescoco = up(...ombro, inclina + curva * 1.5, L.pescoco);
  const cab = up(...pescoco, inclina + curva * 1.5 + cabeca, L.cabeca);
  const membro = (o, [a1, a2], l1, l2) => {
    const m = down(...o, a1, l1);
    return [m, down(...m, a2, l2)];
  };
  const [bt, bf] = bracos;
  const [pt, pf] = pernas;
  const j = [
    cab, pescoco, ombro, cintura, [hx, hy],
    ...membro(ombro, bt, L.braco, L.antebraco), ...membro(ombro, bf, L.braco, L.antebraco),
    ...membro([hx, hy], pt, L.coxa, L.canela), ...membro([hx, hy], pf, L.coxa, L.canela),
  ];
  // Apoia o pé mais baixo na sola (y = 10).
  const dy = 10 - Math.max(j[10][1], j[12][1]);
  return j.map(([x, y]) => [r(x), r(y + dy)]);
}
function poseAr(args) {
  const p = pose(args);
  const dy = (args.quadril?.[1] ?? 1.4) - p[4][1];
  return p.map(([x, y]) => [x, r(y + dy)]);
}

const TAU = Math.PI * 2;

// Ciclo de corrida: 12 poses. Pernas em oposição, joelho dobra mais na volta.
const corrida = Array.from({ length: 12 }, (_, k) => {
  const p = (k / 12) * TAU;
  const perna = (off) => {
    const s = Math.sin(p + off);
    const dobra = 0.3 + Math.max(0, -Math.cos(p + off)) * 1.3;
    return [s * 0.95, s * 0.95 - dobra];
  };
  const braco = (off) => {
    const s = Math.sin(p + off);
    return [s * 0.85, s * 0.85 + 1.4];
  };
  return pose({
    quadril: [0, 1.0], inclina: 0.32, curva: 0.08, cabeca: -0.2,
    pernas: [perna(0), perna(Math.PI)], bracos: [braco(Math.PI), braco(0)],
  });
});

const parado = [0, 1].map((k) => pose({
  quadril: [0, 1.4 + k * 0.4], inclina: 0.04, curva: 0.02 * k,
  pernas: [[-0.26, -0.18], [0.2, 0.1]], bracos: [[-0.2, 0.12 + k * 0.08], [0.26, 0.55 + k * 0.08]],
}));

const deslizar = [pose({
  quadril: [-1.2, 3], inclina: -0.4, curva: 0.15, cabeca: 0.2,
  pernas: [[-0.1, 1.0], [1.15, 1.25]], bracos: [[-1.7, -2.0], [0.8, 1.5]],
})];

const subindo = [poseAr({
  quadril: [0, 1.5], inclina: 0.12, curva: 0.05,
  pernas: [[0.7, -0.55], [1.5, 0.1]], bracos: [[-1.9, -2.3], [1.4, 2.0]],
})];
const caindo = [poseAr({
  quadril: [0, 1.5], inclina: 0.0, curva: -0.05, cabeca: 0.1,
  pernas: [[-0.45, -0.25], [0.5, 0.25]], bracos: [[-2.5, -2.9], [2.2, 2.6]],
})];

// Na parede: a parede fica à frente; mão e pé encostam nela.
const parede = [0, 1].map((k) => pose({
  quadril: [1.2, 2], inclina: 0.1, curva: -0.05, cabeca: -0.15,
  pernas: [[-0.15 - k * 0.05, -0.05], [1.45, 0.5 + k * 0.1]], bracos: [[-0.6, 0.25], [2.1 + k * 0.08, 1.9]],
}));

// Seis dancinhas de vitória, 4 poses cada.
const ped = [[-0.25, -0.2], [0.25, 0.2]];
const danca = [
  // 1. braços para cima, acenando
  [0, 1, 2, 3].map((k) => pose({
    pernas: ped, inclina: Math.sin((k / 4) * TAU) * 0.08,
    bracos: [[-2.6 + Math.sin((k / 4) * TAU) * 0.4, -2.9 + Math.sin((k / 4) * TAU) * 0.7], [2.6 - Math.sin((k / 4) * TAU) * 0.4, 2.9 - Math.sin((k / 4) * TAU) * 0.7]],
  })),
  // 2. aponta para o alto e para baixo, trocando
  [0, 1, 2, 3].map((k) => {
    const lado = k < 2 ? 1 : -1;
    return pose({
      quadril: [lado * 0.6, 1.4], inclina: lado * 0.12, pernas: [[-0.45, -0.3], [0.45, 0.3]],
      bracos: lado > 0 ? [[-0.6, -0.5], [2.5, 2.5]] : [[-2.5, -2.5], [0.6, 0.5]],
    });
  }),
  // 3. polichinelo
  [0, 1, 2, 3].map((k) => {
    const aberto = k % 2 === 1;
    return poseAr({
      quadril: [0, aberto ? 0.2 : 1.4],
      pernas: aberto ? [[-0.55, -0.4], [0.55, 0.4]] : [[-0.1, -0.05], [0.1, 0.05]],
      bracos: aberto ? [[-2.6, -2.8], [2.6, 2.8]] : [[-0.3, -0.2], [0.3, 0.2]],
    });
  }).map((p) => { const dy = 10 - Math.max(p[10][1], p[12][1]); const aberto = p[4][1] < 1; return p.map(([x, y]) => [x, r(y + (aberto ? dy - 2.5 : dy))]); }),
  // 4. reverência
  [0, 1, 2, 3].map((k) => {
    const b = [0, 0.6, 0.9, 0.4][k];
    return pose({
      quadril: [-b * 0.8, 1.6], inclina: b, curva: b * 0.2, cabeca: b * 0.3,
      pernas: [[-0.15, -0.1], [0.2 + b * 0.2, 0.15]], bracos: [[-0.3 - b, 0.2], [0.8 + b * 0.6, 2.4]],
    });
  }),
  // 5. requebrado, mãos na cintura
  [0, 1, 2, 3].map((k) => {
    const s = Math.sin((k / 4) * TAU);
    return pose({
      quadril: [s * 1.2, 1.5], inclina: -s * 0.18, curva: s * 0.2,
      pernas: [[-0.3 + s * 0.15, -0.15], [0.3 + s * 0.15, 0.15]], bracos: [[-1.2, 0.9], [1.2, -0.9]],
    });
  }),
  // 6. socos no ar, alternando
  [0, 1, 2, 3].map((k) => {
    const cima = k % 2 === 0;
    return pose({
      quadril: [0, cima ? 1.0 : 1.8], inclina: 0.05, pernas: [[-0.35, -0.25], [0.35, 0.25]],
      bracos: cima ? [[-1.0, 0.6], [2.4, 2.5]] : [[-2.4, -2.5], [1.0, -0.6]],
    });
  }),
];

const saida = {
  _doc: 'Poses-chave do ninja do Z++ (geradas por tools/poses/gerar.mjs). Cada pose: 13 articulações [x, y] em px, olhando para a direita, centro de colisão em (0, 0). Ordem: cabeça, pescoço, ombro, cintura, quadril, cotovelo e mão de trás, cotovelo e mão da frente, joelho e pé de trás, joelho e pé da frente.',
  ossos: [[0, 1], [1, 2], [2, 3], [3, 4], [2, 5], [5, 6], [2, 7], [7, 8], [4, 9], [9, 10], [4, 11], [11, 12]],
  parado, corrida, deslizar, subindo, caindo, parede, dancas: danca,
};
writeFileSync(new URL('../../src/render/poses.json', import.meta.url), JSON.stringify(saida) + '\n');
console.log('poses.json: corrida', corrida.length, 'danças', danca.length);
