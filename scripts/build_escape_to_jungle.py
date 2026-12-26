"""Build the authored collision-matched blocks and puzzle props for The Flooded Gate."""
import json
import math
import random
from pathlib import Path

import build_jungle_run_assets as kit
from build_jungle_run_assets import Glb, Shape, foliage

ROOT = Path(__file__).resolve().parents[1]
LEVEL = json.loads((ROOT / "src/Games/EscapeToJungle/floodedGate.json").read_text())
kit.OUTPUT = ROOT / "src/assets/game/escape-to-jungle"
kit.OUTPUT.mkdir(parents=True, exist_ok=True)
PALETTE = {"floor": "626149", "soil": "4d5235", "moss": "687349", "blocks": "6e786d",
           "iron": "403d31", "bronze": "b7874c", "mark": "eec57c", "wet": "27aeb2",
           "wetlight": "a9e5cb", "basin": "2c4b49", "plank": "96714c", "paint": "a15442"}
rng = random.Random(8634)


def asset():
    document = Glb(PALETTE)
    document.data["asset"]["generator"] = "WallFlash Escape to Jungle"
    return document


def slab(shape, spec, height, material, top=0):
    x0, x1, z0, z1 = (spec[key] for key in ("x0", "x1", "z0", "z1"))
    shape.box(material, ((x0 + x1) / 2, top - height / 2, (z0 + z1) / 2),
              (x1 - x0, height, z1 - z0))


def stonework(shape, spec, height):
    x0, x1, z0, z1 = (spec[key] for key in ("x0", "x1", "z0", "z1"))
    for layer in range(math.ceil(height / .43)):
        step = (x1 - x0) / max(1, round((x1 - x0) / .9))
        for column in range(max(1, round((x1 - x0) / .9))):
            shape.box("blocks", (x0 + (column + .5) * step, layer * .43 + .212, (z0 + z1) / 2),
                      (step - .026, .414, z1 - z0), rng.uniform(.65, 1))
    shape.box("moss", ((x0+x1)/2, height+.02, (z0+z1)/2), (x1-x0, .13, z1-z0), .7)


def cover_floor(shape, spec, dirt=False):
    slab(shape, spec, 3.25, "soil")
    x0, x1, z0, z1 = (spec[key] for key in ("x0", "x1", "z0", "z1"))
    rows = max(1, round((z1-z0) / 1.28))
    columns = max(1, round((x1-x0) / 1.12))
    step_x, step_z = (x1-x0) / columns, (z1-z0) / rows
    for row in range(rows):
        for column in range(columns):
            x, z = x0+(column+.5)*step_x, z0+(row+.5)*step_z
            if dirt and column % 4 == 0 and row % 3 == 0:
                continue
            y = .012
            inset = .035 if not dirt else .08
            hx, hz = step_x / 2 - inset, step_z / 2 - inset
            shape.face("moss" if dirt else "floor",
                       [(x-hx,y,z-hz),(x-hx,y,z+hz),(x+hx,y,z+hz),(x+hx,y,z-hz)],
                       rng.uniform(.7, 1.09))


def chain(shape, points):
    for (a, b) in zip(points, points[1:]):
        shape.tube("iron", a, b, .035, sides=5)
        length = math.dist(a, b)
        for index in range(max(1, int(length / .17))):
            t = (index + .5) / max(1, int(length / .17))
            point = tuple(first + (second-first)*t for first,second in zip(a,b))
            shape.oval("bronze", point, (.058, .042, .063), sides=5, rows=3, shade=.71)


def arrow(shape, x, z, yaw, material, size=1, y=.046):
    local = [(-.18,-.43),(.18,-.43),(.18,.05),(.42,.05),(0,.62),(-.42,.05),(-.18,.05)]
    points = [(x+(u*math.cos(yaw)+v*math.sin(yaw))*size, y,
               z+(-u*math.sin(yaw)+v*math.cos(yaw))*size) for u,v in local]
    shape.face(material, list(reversed(points)), .94)


yard = asset()
ground = Shape()
cover_floor(ground, LEVEL["ground"][0])
for bounds in LEVEL["walls"][:4]:
    stonework(ground, bounds, 3 if bounds["z0"] > 24 else 1.6)
ground.box("blocks", (0, 3.52, 25.12), (4.45,.55,1.25), .9)
for x in (-7.81, 7.81):
    ground.box("moss", (x,.46,12.2), (.38,.91,24.4), .85)
ground.box("blocks", (0,.52,.19), (16,1.04,.38), .77)
crate = LEVEL["crate"]
for side in (-1,1):
    ground.box("iron", (crate["x"]+side*.55,.027,12.3), (.065,.057,11.5), .95)
    for n in range(14):
        ground.box("bronze", (crate["x"]+side*.55,.043,7+n*.78), (.126,.046,.12), .8)
ground.box("iron", (crate["x"],.038,crate["plate"]), (1.68,.077,1.68), .82)
chain(ground, [(crate["x"]+.85,.14,crate["plate"]),(-1.44,.12,19.3),(1.92,.12,22.8),(1.92,3.3,24.4),(0,3.3,25.02)])
yard.node("Waterworks yard", ground)
plate = Shape()
plate.box("bronze", (0,.12,0), (1.25,.23,1.25), .94)
for i in (-1,1):
    plate.box("mark", (i*.46,.244,0), (.078,.021,1.05))
    plate.box("mark", (0,.244,i*.46), (1.05,.021,.078))
yard.node("plate", plate, position=[crate["x"],0,crate["plate"]])
yard.write("yard")

river = asset()
bank = Shape()
cover_floor(bank, LEVEL["ground"][1])
stonework(bank, LEVEL["walls"][4], 1.25)
for z in (26,45.65):
    for x in (-4.41,4.41):
        bank.box("blocks", (x,.24,z), (5.15,.47,.32), .81)
for x in (-6.85,6.85):
    bank.box("moss", (x,.49,34.9), (.35,.98,18.2), .73)
for x,z,rot in [(4.55,37.1,0),(3.25,39.6,-.73),(1.2,40.4,-1.37),(-1.35,41.4,-1.0),(-3.12,42.13,-.82)]:
    arrow(bank,x,z,rot,"mark",.59)
for x,z in [(3.8,39.1),(2.3,40),(0,40.4),(-2.4,41.4)]:
    bank.box("basin", (x,.037,z), (1.35,.07,.22), .86, yaw=-.39)
bank.tube("iron", (-4.1,.69,43),(-4.1,.1,45.83), .063)
bank.tube("iron", (-4.1,.1,45.83),(-1.51,.1,46.12), .063)
bank.box("bronze", (-4.1,.26,43), (1.29,.53,1.18), .69)
bank.tube("bronze", (4.55,.1,35.4),(4.55,.48,35.4), .72, sides=16, shade=.85)
river.node("Sluice bank", bank)

disc = Shape()
disc.tube("stone", (0,.41,0),(0,.65,0), .54, sides=12)
disc.box("iron", (0,.72,-.045), (.21,.14,.75), .84)
arrow(disc,0,.04,0,"mark",.75,.71)
river.node("diverter",disc,position=[4.55,0,35.4])
crank = Shape()
crank.tube("iron", (0,-.02,0),(0,.77,0), .095)
crank.tube("bronze", (0,.77,0),(.56,.77,0), .077)
crank.tube("wood", (.56,.73,0),(.56,1.03,0), .077)
river.node("crank",crank,position=[-4.1,.53,43])
wheel = Shape()
wheel.tube("bronze", (0,0,-.36),(0,0,.36), .68, sides=14)
for i in range(10):
    yaw = i*math.tau/10
    wheel.tube("wood", (0,0,.38),(.82*math.cos(yaw),.82*math.sin(yaw),.38), .052)
river.node("wheel",wheel,position=[-5.6,.94,44.5])

bridge=Shape()
for i in range(30):
    bridge.box("plank", (0,-.135,(i+.50)/3), (2.56,.24,.315), rng.uniform(.69,1.05))
for x in (-1.21,1.21):
    bridge.box("iron", (x,-.25,5), (.12,.17,10), .91)
    for z in (.25,3.2,6.4,9.75):
        bridge.box("wood", (x,.35,z), (.098,.7,.11), .8)
    bridge.tube("rope",(x,.59,.25),(x,.59,9.75),.038,sides=5)
river.node("bridge",bridge,position=[0,0,46])
flows = [
    [(4.55,35.4),(5.8,37.45),(6.0,41)],
    [(4.55,35.4),(5.0,32.6),(6.2,30.2)],
    [(4.55,35.4),(3.6,39.1),(1.95,40.15),(-.2,40.62),(-2.4,41.45),(-4.6,42.05),(-5.6,44.5)]
]
for index, points in enumerate(flows):
    channel=Shape()
    water=Shape()
    for (x0,z0),(x1,z1) in zip(points,points[1:]):
        channel.tube("basin",(x0,.02,z0),(x1,.02,z1),.14,sides=5)
        water.tube("wet",(x0,.08,z0),(x1,.08,z1),.075,sides=5)
    river.node("channel-" + str(index), channel)
    river.node("flow-" + str(index), water)
bubble=Shape()
bubble.oval("wetlight", (0,0,0), (.09,.015,.15), sides=6,rows=3)
for n in range(5):
    river.node("bubble-" + str(n),bubble)
river.write("riverworks")

trail=asset()
ground=Shape()
for bounds in LEVEL["ground"][2:]:
    cover_floor(ground,bounds,True)
for z, center, yaw in [(62,-.4,-.55),(67,-4.2,-.85),(71,-4.9,0),(75,-4.9,0),
                       (84,-4.9,.45),(87,-.3,1.4),(89,4.3,1.1),(93,6.15,.12),(96,6.15,0)]:
    arrow(ground,center,z,yaw,"mark",.64)
for x,z in [(-10.08,77.0),(-10.05,80),(-9.8,82.45),(-8.85,82.48),(-10.2,78.3)]:
    ground.oval("blocks",(x,.62,z),(.56,1.0,.78),sides=7,rows=4,shade=.85)
for x,z in [(-7.55,67),(-7.55,72.1),(-2.45,75),(-2.45,78.6),(7.1,85),(8.8,91),
            (-9.8,77.5),(-9.6,81.2),(-7.6,84.9),(2.9,96.0),(8.82,96.7),(7.8,101.7)]:
    foliage(ground,rng,x,.01,z,.71)
for i in (-1,1):
    ground.box("mark",(-8.9+i*.46,.029,79),(.052,.025,.9),.91)
    ground.box("mark",(-8.9,.029,79+i*.45),(.91,.025,.052),.91)
ground.tube("wood", (7.65,3.55,96.45),(9,3.78,95.35), .19, sides=8)
ground.tube("wood", (5.55, .86,58.25),(6.9,1.09,58.13), .12, sides=7)
trail.node("Trail and lookout alcove",ground)
sign=Shape()
sign.tube("wood",(0,0,0),(0,2.65,0),.12,sides=8)
sign.box("paint",(0,2.27,-.02),(1.32,.76,.13),.9)
sign.box("mark",(0,2.28,-.103),(.72,.062,.04),.96)
for side in (-1,1):
    sign.tube("mark",(0,2.63,-.122),(side*.34,2.12,-.122),.047,sides=5)
sign.box("bronze",(0,.16,0),(.84,.32,.66),.89)
trail.node("ranger-marker",sign,position=[LEVEL["marker"]["x"],0,LEVEL["marker"]["z"]])
leaves=Shape()
foliage(leaves,rng,0,0,0,1.23)
trail.node("crossing-leaves",leaves,position=[-7.8,.04,81])
trail.write("trail")

indicator = asset()
pointer = Shape()
pointer.tube("mark", (0,.55,0),(0,.11,0), .065,sides=6)
pointer.tube("mark", (0,.17,0),(0,0,0), .20, .012, sides=7)
indicator.node("Hint arrow", pointer)
indicator.write("indicator")
