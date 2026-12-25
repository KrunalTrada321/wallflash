"""Bake the trail encounter meshes using the Jungle Run GLB writer."""

from pathlib import Path
import sys

sys.dont_write_bytecode = True
import build_jungle_run_assets as assets


def save(name, shape, colors=None):
    model = assets.Glb(colors)
    model.node(name, shape)
    model.write(name)


def build():
    assets.OUTPUT = Path(__file__).resolve().parents[1] / "src/assets/game/jungle-run"
    rubble = assets.Shape()
    for x, z, size in [(-.41, .12, .28), (.10, .03, .43), (.53, -.14, .24), (-.11, -.29, .29)]:
        rubble.oval("stone", (x, size * .4, z), (size, size * .65, size), sides=7, rows=3)
    save("encounter-rubble", rubble)

    vines = assets.Shape()
    vines.tube("wood", (-.77, 1.91, .04), (.77, 1.94, .04), .11)
    for i in range(9):
        x = (i - 4) * .18
        end = (x + .07, 1.02 + (i % 3) * .12, -.06)
        vines.tube("fern", (x, 1.89, .05), end, .021, sides=5)
        for j in range(3):
            y = 1.23 + .20 * j
            direction = -1 if j % 2 else 1
            vines.oval("leaf", (x + direction * .09, y, -.08), (.14, .048, .10), sides=6, rows=2)
    save("encounter-vines", vines)

    fire = assets.Shape()
    for i in range(7):
        x = (i - 3) * .19
        h = .43 + ((i * 7) % 5) * .095
        fire.tube("paint", (x, .015, 0), (x + .075, h, .06), .136, .003, sides=5)
        fire.tube("gold", (x, .01, -.055), (x + .04, h * .63, -.04), .082, .003, sides=5)
    save("encounter-fire", fire, {"paint": "ff6b13", "gold": "ffe885"})

    rope = assets.Shape()
    rope.tube("rope", (0, 0, 0), (0, -1, 0), .045, sides=8)
    for j in range(1, 22):
        rope.tube("wood", (0, -j / 22, 0), (0, -j / 22 - .012, 0), .047, sides=7)
    rope.oval("rope", (0, -1, 0), (.09, .033, .09), sides=7, rows=3)
    save("encounter-rope", rope)

    anchor = assets.Shape()
    anchor.tube("wood", (-2.8, 4.45, .24), (2.8, 4.45, .24), .14, sides=8)
    for x in (-2.66, 2.66):
        anchor.tube("wood", (x, -.12, .25), (x, 4.52, .25), .13, sides=8)
    save("encounter-anchor", anchor)

    gate = assets.Shape()
    for i in range(7):
        x = (i - 3) * .22
        gate.box("wood", (x, .64, 0), (.11, 1.27, .15))
    for y in (.13, 1.12):
        gate.box("paint", (0, y, -.073), (1.53, .17, .20))
    save("encounter-gate", gate)


if __name__ == "__main__":
    build()
