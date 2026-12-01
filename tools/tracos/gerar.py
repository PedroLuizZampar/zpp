"""Gera os traços de referência da física do ninja.

Roda cada cenário de cenarios.json no simulador comunitário nclone
(https://github.com/SimonV42/nclone) e grava, para cada quadro, posição,
velocidade e estado do ninja em src/core/physics/__tracos__/.

O nclone não faz parte deste repositório: ele é só a referência de
comportamento. Uso:

    git clone https://github.com/SimonV42/nclone /caminho/nclone
    NCLONE_DIR=/caminho/nclone python3 tools/tracos/gerar.py
"""
import json
import os
import random
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SAIDA = os.path.join(RAIZ, "src", "core", "physics", "__tracos__")

nclone_dir = os.environ.get("NCLONE_DIR")
if not nclone_dir:
    sys.exit("defina NCLONE_DIR com o caminho do nclone")
sys.path.insert(0, nclone_dir)
sys.argv = [sys.argv[0], "--basic-sim"]  # o nsim lê argumentos ao ser importado
import nsim  # noqa: E402

TECLAS = {"-": 0, "J": 1, "R": 2, "RJ": 3, "L": 4, "LJ": 5}
HOR = {0: 0, 1: 0, 2: 1, 3: 1, 4: -1, 5: -1, 6: -1, 7: -1}
JUMP = {0: 0, 1: 1, 2: 0, 3: 1, 4: 0, 5: 1, 6: 0, 7: 1}


def map_data(fase, spawn):
    """Monta o formato binário que o nclone lê: tiles em 184..1149, ninja em 1230."""
    dados = [0] * 1235
    for linha, texto in enumerate(fase["tiles"]):
        for coluna, ch in enumerate(texto):
            dados[184 + coluna + linha * 42] = int(ch, 36)
    dados[1230] = 0
    dados[1231], dados[1232] = spawn
    return dados


def inputs_do_cenario(c):
    if "aleatorio" in c:
        rng = random.Random(c["aleatorio"]["semente"])
        out = []
        while len(out) < c["aleatorio"]["quadros"]:
            out += [rng.choice(list(TECLAS.values()))] * rng.randint(1, 40)
        return out[: c["aleatorio"]["quadros"]]
    out = []
    for teclas, quadros in c["inputs"]:
        out += [TECLAS[teclas]] * quadros
    return out


def rodar(c):
    with open(os.path.join(RAIZ, "levels", c["fase"] + ".json"), encoding="utf-8") as f:
        fase = json.load(f)
    inputs = inputs_do_cenario(c)
    sim = nsim.Simulator()
    sim.load(map_data(fase, c["spawn"]))
    quadros = []
    for inp in inputs:
        sim.tick(HOR[inp], JUMP[inp])
        n = sim.ninja
        quadros.append([n.xpos, n.ypos, n.xspeed, n.yspeed, n.state])
        if n.state == 6:
            break
    return {"nome": c["nome"], "fase": c["fase"], "spawn": c["spawn"], "inputs": inputs[: len(quadros)], "quadros": quadros}


def main():
    with open(os.path.join(os.path.dirname(__file__), "cenarios.json"), encoding="utf-8") as f:
        cenarios = json.load(f)["cenarios"]
    os.makedirs(SAIDA, exist_ok=True)
    for c in cenarios:
        traco = rodar(c)
        with open(os.path.join(SAIDA, c["nome"] + ".json"), "w", encoding="utf-8") as f:
            json.dump(traco, f, separators=(",", ":"))
        ultimo = traco["quadros"][-1]
        print(f'{c["nome"]}: {len(traco["quadros"])} quadros, estado final {ultimo[4]}')


if __name__ == "__main__":
    main()
