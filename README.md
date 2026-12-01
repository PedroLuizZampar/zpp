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

Controles: ← → (ou A D) para andar, Z / Espaço / ↑ para pular. A fase
inicial tem todos os objetos clássicos; `?fase=laboratorio` e
`?fase=mostruario` abrem as fases de teste de física e de tiles.

## Estrutura

```
src/core/     simulação pura: sem DOM, Canvas nem relógio
  constants.ts  grade 42 × 23, célula de 24 px, 60 Hz
  input.ts      input de um quadro em 3 bits (o replay é a lista deles)
  loop.ts       passo fixo de 1/60 s com acumulador
  tiles.ts      os 34 formatos de tile
  level.ts      formato de fase em JSON
  sim.ts        avança um quadro por vez
  physics/      física do ninja, segmentos de colisão e testes de traço
  entities/     objetos clássicos (ouro, saída, portas, minas, launch pad…)
src/render/   Canvas 2D e paletas (só leem o estado)
src/app/      teclado e integração com o navegador
levels/       fases em JSON
tools/tracos/ gerador dos traços de referência da física
```

### Formato de fase

`tiles` são 23 linhas de 42 caracteres. Cada caractere é o ID do tile em base
36 (`0` vazio, `1` cheio, `2`–`x` os demais formatos). Posições de entidade
ficam em unidades de 6 px (4 por célula), contadas a partir do canto da borda.

Entidades (`t`): `ninja`, `ouro`, `mina`, `toggle_mina`, `boost_pad`,
`bounce_block`, `saida` (com `interruptor: {x, y}`), `porta`,
`porta_trancada` e `alcapao` (com `orient` e `interruptor`), `launch_pad` e
`plataforma` (com `orient`, de 0 a 7: 0 direita, 2 baixo, 4 esquerda, 6 cima).

## Física e testes de traço

A física do ninja reproduz a de referência quadro a quadro. Os arquivos em
`src/core/physics/__tracos__/` foram gerados pelo simulador comunitário
[nclone](https://github.com/SimonV42/nclone) a partir dos cenários de
`tools/tracos/cenarios.json`, e `fidelidade.test.ts` exige que o nosso motor
produza exatamente a mesma posição, velocidade e estado em todos os quadros.
O nclone não faz parte deste repositório: é só a referência de comportamento.

Para gerar os traços de novo (por exemplo, depois de adicionar um cenário):

```bash
git clone https://github.com/SimonV42/nclone /caminho/nclone
NCLONE_DIR=/caminho/nclone python3 tools/tracos/gerar.py
```

Regra: nenhuma mudança na física entra sem os testes de traço passando.

## Estado

- **F0:** loop de 60 Hz, teclado, desenho dos 34 tiles, deploy no GitHub Pages.
- **F1:** física do ninja (correr, pular, rampas, curvas, parede, morte por
  impacto), validada por traços. O ninja ainda é um círculo provisório.
- **F2:** objetos clássicos, cronômetro (90 s, ouro +2 s) e vitória na saída.
  21 traços de referência no total, todos batendo bit a bit.
