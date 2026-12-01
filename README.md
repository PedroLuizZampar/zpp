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

Controles: ← → (ou A D) para andar, Z / Espaço / ↑ para pular. P troca a
paleta, M liga/desliga a música, N os efeitos sonoros e T o rastro do trajeto
(a tentativa anterior fica marcada em cinza). A fase
inicial tem todos os objetos clássicos; `?fase=inimigos` abre a sala dos
inimigos, e `?fase=laboratorio` e `?fase=mostruario` as fases de teste de
física e de tiles.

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
                e inimigos (enemies.ts); factory.ts monta as entidades da fase
src/render/   Canvas 2D (só lê o estado)
  ninjaAnim.ts  esqueleto de 13 articulações, faixa e ragdoll (Verlet)
  poses.json    poses-chave do ninja (geradas por tools/poses/gerar.mjs)
  efeitos.ts    partículas, portas abrindo, thwump piscando, rastro
  paletas/      paletas em JSON (12 tokens cada, com teste de contraste)
src/audio/    som sintetizado com Web Audio, sem arquivos
  motor.ts      efeitos, sons contínuos e a trilha
  musica.json   progressão e padrões tocados pelo sequenciador
src/app/      teclado, eventos de apresentação e integração com o navegador
levels/       fases em JSON
tools/tracos/ gerador dos traços de referência da física
tools/poses/  gerador das poses do ninja
```

### Formato de fase

`tiles` são 23 linhas de 42 caracteres. Cada caractere é o ID do tile em base
36 (`0` vazio, `1` cheio, `2`–`x` os demais formatos). Posições de entidade
ficam em unidades de 6 px (4 por célula), contadas a partir do canto da borda.

Entidades (`t`): `ninja`, `ouro`, `mina`, `toggle_mina`, `boost_pad`,
`bounce_block`, `saida` (com `interruptor: {x, y}`), `porta`,
`porta_trancada` e `alcapao` (com `orient` e `interruptor`), `launch_pad` e
`plataforma` (com `orient`, de 0 a 7: 0 direita, 2 baixo, 4 esquerda, 6 cima).

Inimigos: `zap_drone` e `mini_drone` (com `orient` e `modo`: 0 segue a parede
no sentido horário, 1 anti-horário, 2 e 3 vagam), `floorguard`, `thwump` (com
`orient`: o lado que ataca), `shove_thwump` e `death_ball`.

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

Nos traços da sala dos inimigos, as posições de todos os inimigos também são
comparadas, inclusive por 600 quadros depois da morte do ninja.

Uma diferença proposital: a grade de 12 px que drones, thwumps e floorguards
usam para enxergar paredes é combinada de forma simétrica entre tiles vizinhos.
No nclone essa combinação depende da ordem de leitura e deixa drones
atravessarem tetos e paredes à esquerda; o gerador aplica a mesma regra
simétrica ao nclone antes de gravar os traços (`bordas_simetricas`).

Regra: nenhuma mudança na física entra sem os testes de traço passando.

## Estado

- **F0:** loop de 60 Hz, teclado, desenho dos 34 tiles, deploy no GitHub Pages.
- **F1:** física do ninja (correr, pular, rampas, curvas, parede, morte por
  impacto), validada por traços. O ninja ainda é um círculo provisório.
- **F2:** objetos clássicos, cronômetro (90 s, ouro +2 s) e vitória na saída.
  21 traços de referência no total, todos batendo bit a bit.
- **F3:** inimigos (zap drone, mini drone, floorguard, thwump, shove thwump,
  death ball), morte por esmagamento, e o ninja de palito com poses próprias
  (parado, correndo, derrapando, no ar, na parede, comemorando) que se desmonta
  ao morrer. 29 traços, todos bit a bit.
- **F4:** visual e som. Ninja de 13 articulações com poses-chave em JSON
  (ciclo de corrida de 12 poses e 6 dancinhas de vitória), inclinação nas
  rampas, faixa com física de corda, ragdoll que colide com os tiles (a mina
  separa os membros), partículas, paletas trocáveis, efeitos sonoros e trilha
  sintetizados que ficam mais intensos quando o tempo acaba.
