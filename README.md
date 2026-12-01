# Z++

Jogo de plataforma 2D para navegador, de sala única: uma tela, uma ideia. O
movimento do ninja é baseado em momentum, com três botões (esquerda, direita,
pular), e tudo o que aparece na tela é desenhado em código, sem imagens.

## Rodar

```bash
npm install
npm run dev      # servidor local com recarga
npm test         # testes (Vitest)
npm run build    # build estático em dist/
```

Controles: ← → (ou A D) para andar, Z / Espaço / ↑ para pular.

## Estrutura

```
src/core/     simulação pura: sem DOM, Canvas nem relógio
  constants.ts  grade 42 × 23, célula de 24 px, 60 Hz
  input.ts      input de um quadro em 3 bits (o replay é a lista deles)
  loop.ts       passo fixo de 1/60 s com acumulador
  tiles.ts      os 34 formatos de tile
  level.ts      formato de fase em JSON
  sim.ts        avança um quadro por vez
src/render/   Canvas 2D e paletas (só leem o estado)
src/app/      teclado e integração com o navegador
levels/       fases em JSON
```

### Formato de fase

`tiles` são 23 linhas de 42 caracteres. Cada caractere é o ID do tile em base
36 (`0` vazio, `1` cheio, `2`–`x` os demais formatos). Posições de entidade
ficam em unidades de 6 px (4 por célula).

## Estado

**F0 (esqueleto):** loop de 60 Hz, leitura de teclado por quadro, desenho dos
34 tiles e deploy no GitHub Pages. O ninja ainda não se move: a física entra na
F1, validada por traços de referência gerados com o simulador comunitário.
