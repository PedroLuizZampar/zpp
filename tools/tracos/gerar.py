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
sys.argv = [sys.argv[0]]  # o nsim lê argumentos ao ser importado (simulação completa, com inimigos)
import nsim  # noqa: E402

TECLAS = {"-": 0, "J": 1, "R": 2, "RJ": 3, "L": 4, "LJ": 5}
HOR = {0: 0, 1: 0, 2: 1, 3: 1, 4: -1, 5: -1, 6: -1, 7: -1}
JUMP = {0: 0, 1: 1, 2: 0, 3: 1, 4: 0, 5: 1, 6: 0, 7: 1}


TIPOS = {
    "mina": 1, "ouro": 2, "saida": 3, "porta": 5, "porta_trancada": 6, "alcapao": 8,
    "launch_pad": 10, "plataforma": 11, "bounce_block": 17, "toggle_mina": 21, "boost_pad": 24,
    "zap_drone": 14, "floorguard": 16, "thwump": 20, "death_ball": 25, "mini_drone": 26, "shove_thwump": 28,
}
# Inimigos cujas posições também entram no traço, na ordem de atualização.
INIMIGOS = (14, 16, 20, 25, 26, 28)
INTERRUPTOR = {"porta_trancada": 7, "alcapao": 9}


def registros_de_entidades(entidades):
    """Registros de 5 bytes (tipo, x, y, orientação, modo) na ordem canônica:
    a do JSON, com todas as saídas agrupadas na posição da primeira e seus
    interruptores logo depois. Mesma regra de canonicalOrder() no jogo."""
    saidas = [e for e in entidades if e["t"] == "saida"]
    regs = []
    saidas_postas = False
    for e in entidades:
        t = e["t"]
        if t == "ninja" or t not in TIPOS:
            continue
        if t == "saida":
            if not saidas_postas:
                regs += [[3, s["x"], s["y"], 0, 0] for s in saidas]
                regs += [[4, s["interruptor"]["x"], s["interruptor"]["y"], 0, 0] for s in saidas]
                saidas_postas = True
            continue
        regs.append([TIPOS[t], e["x"], e["y"], e.get("orient", 0), e.get("modo", 0)])
        if t in INTERRUPTOR:
            regs.append([INTERRUPTOR[t], e["interruptor"]["x"], e["interruptor"]["y"], 0, 0])
    return regs, len(saidas)


def map_data(fase, spawn):
    """Monta o formato binário que o nclone lê: tiles em 184..1149, contagem
    de cada tipo em 1150 + 2*tipo, ninja em 1230 e as demais entidades em seguida."""
    dados = [0] * 1230
    for linha, texto in enumerate(fase["tiles"]):
        for coluna, ch in enumerate(texto):
            dados[184 + coluna + linha * 42] = int(ch, 36)
    regs, n_saidas = registros_de_entidades(fase.get("entidades", []))
    for r in regs:
        if r[0] != 4:
            dados[1150 + 2 * r[0]] += 1
    assert dados[1156] == n_saidas
    dados += [0, spawn[0], spawn[1], 0, 0]
    for r in regs:
        dados += r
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


def bordas_simetricas(sim):
    """Recalcula as bordas da grade de 12 px com a regra simétrica do jogo.

    O nclone combina as bordas de dois tiles vizinhos com `v if atual == 0
    else 0`, o que depende da ordem de leitura: a borda de um tile sólido é
    apagada quando o vizinho de cima/da esquerda também marcou borda ali, e
    drones atravessam tetos e paredes à esquerda. O jogo usa: se só um dos
    lados tem borda, vale ela; se os dois têm, some (está no meio de sólido).
    """
    for x in range(88):
        for y in range(51):
            sim.tile_hor_grid_edge_dic[(x, y)] = 1 if y in (0, 50) else 0
    for x in range(89):
        for y in range(50):
            sim.tile_ver_grid_edge_dic[(x, y)] = 1 if x in (0, 88) else 0

    def combinar(atual, v):
        return v if atual == 0 else (atual if v == 0 else 0)

    for (cx, cy), tile in sim.tile_dic.items():
        if tile not in sim.TILE_GRID_EDGE_MAP:
            continue
        bordas = sim.TILE_GRID_EDGE_MAP[tile]
        for y in range(3):
            for x in range(2):
                k = (2 * cx + x, 2 * cy + y)
                sim.tile_hor_grid_edge_dic[k] = combinar(sim.tile_hor_grid_edge_dic[k], bordas[2 * y + x])
        for x in range(3):
            for y in range(2):
                k = (2 * cx + x, 2 * cy + y)
                sim.tile_ver_grid_edge_dic[k] = combinar(sim.tile_ver_grid_edge_dic[k], bordas[2 * x + y + 6])


def rodar(c):
    with open(os.path.join(RAIZ, "levels", c["fase"] + ".json"), encoding="utf-8") as f:
        fase = json.load(f)
    inputs = inputs_do_cenario(c)
    sim = nsim.Simulator()
    sim.load(map_data(fase, c["spawn"]))
    # As portas já marcaram suas bordas (dicionário separado); só os tiles mudam.
    bordas_simetricas(sim)
    quadros = []
    inimigos = []
    for inp in inputs:
        sim.tick(HOR[inp], JUMP[inp])
        n = sim.ninja
        quadros.append([n.xpos, n.ypos, n.xspeed, n.yspeed, n.state])
        inimigos.append([v for t in INIMIGOS for e in sim.entity_dic[t] for v in (e.xpos, e.ypos)])
        if n.state == 6:
            break
    eventos = [tuple(__import__("struct").unpack("<HBHB", e))[1:4:2] for e in sim.collisionlog]
    traco = {"nome": c["nome"], "fase": c["fase"], "spawn": c["spawn"], "inputs": inputs[: len(quadros)], "quadros": quadros}
    if any(inimigos):
        traco["inimigos"] = inimigos
    # Depois da morte, os inimigos seguem andando sem depender do ninja:
    # mais quadros de patrulha, ricochete e retorno para comparar.
    if c.get("apos_morte") and sim.ninja.state == 6:
        depois = []
        for _ in range(c["apos_morte"]):
            sim.tick(0, 0)
            depois.append([v for t in INIMIGOS for e in sim.entity_dic[t] for v in (e.xpos, e.ypos)])
        traco["inimigos_apos_morte"] = depois
    return traco, eventos


def main():
    with open(os.path.join(os.path.dirname(__file__), "cenarios.json"), encoding="utf-8") as f:
        cenarios = json.load(f)["cenarios"]
    os.makedirs(SAIDA, exist_ok=True)
    for c in cenarios:
        traco, eventos = rodar(c)
        with open(os.path.join(SAIDA, c["nome"] + ".json"), "w", encoding="utf-8") as f:
            json.dump(traco, f, separators=(",", ":"))
        ultimo = traco["quadros"][-1]
        tipos = sorted({t for t, _ in eventos})
        print(f'{c["nome"]}: {len(traco["quadros"])} quadros, estado final {ultimo[4]}, objetos tocados {tipos}')


if __name__ == "__main__":
    main()
