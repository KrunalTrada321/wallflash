"""Rebuild the original Jungle Run prototype GLBs outside the app bundle."""

import argparse
import json
import math
import random
import shutil
import struct
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "artifacts/jungle-run-prototype/geometry"
LENGTH = 26


def color(hex_value):
    srgb = [int(hex_value[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [(c / 12.92 if c < .04045 else ((c + .055) / 1.055) ** 2.4) for c in srgb]


PALETTE = {
    "bark": "614332", "wood": "a57a4b", "sand": "be9460", "stone": "8a8872",
    "shade": "4c5954", "leaf": "548943", "darkleaf": "315d45", "fern": "8cab49",
    "water": "368b8a", "foam": "82cbaf", "paint": "d45e3f", "rope": "d7b486",
    "gold": "ffce56", "skin": "c48c60", "cloth": "76a764", "pants": "4f5545",
}


class Shape:
    def __init__(self):
        self.faces = {}

    def face(self, material, vertices, shade=1):
        a, b, c, *_ = vertices
        u = [q - p for p, q in zip(a, b)]
        v = [q - p for p, q in zip(a, c)]
        cross = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
        length = math.sqrt(sum(n * n for n in cross))
        if length < 1e-8:
            return
        self.faces.setdefault(material, []).append((vertices, tuple(n / length for n in cross), shade))

    def box(self, material, center, size, shade=1, yaw=0):
        x, y, z = center
        w, h, d = (val / 2 for val in size)
        points = [(-w, -h, -d), (w, -h, -d), (w, h, -d), (-w, h, -d),
                  (-w, -h, d), (w, -h, d), (w, h, d), (-w, h, d)]
        cos, sin = math.cos(yaw), math.sin(yaw)
        p = [(x + a * cos + c * sin, y + b, z - a * sin + c * cos) for a, b, c in points]
        for indices, light in [((1, 0, 3, 2), .86), ((4, 5, 6, 7), .96), ((0, 4, 7, 3), .83),
                               ((5, 1, 2, 6), .91), ((3, 7, 6, 2), 1), ((0, 1, 5, 4), .64)]:
            self.face(material, [p[i] for i in indices], shade * light)

    def tube(self, material, start, end, radius, tip=None, sides=7, shade=1):
        dx, dy, dz = (b - a for a, b in zip(start, end))
        length = math.sqrt(dx * dx + dy * dy + dz * dz)
        axis = (dx / length, dy / length, dz / length)
        ref = (0, 1, 0) if abs(axis[1]) < .9 else (1, 0, 0)
        u = (ref[1] * axis[2] - ref[2] * axis[1], ref[2] * axis[0] - ref[0] * axis[2], ref[0] * axis[1] - ref[1] * axis[0])
        ul = math.sqrt(sum(a * a for a in u))
        u = tuple(a / ul for a in u)
        v = (axis[1] * u[2] - axis[2] * u[1], axis[2] * u[0] - axis[0] * u[2], axis[0] * u[1] - axis[1] * u[0])
        def ring(origin, width):
            return [tuple(o + width * (a * math.cos(i * math.tau / sides) + b * math.sin(i * math.tau / sides))
                          for o, a, b in zip(origin, u, v)) for i in range(sides)]
        lo, hi = ring(start, radius), ring(end, radius if tip is None else tip)
        for i in range(sides):
            j = (i + 1) % sides
            self.face(material, [lo[i], lo[j], hi[j], hi[i]], shade * (.86 + .13 * (i % 4) / 3))
        self.face(material, lo[::-1], shade * .73)
        self.face(material, hi, shade)

    def oval(self, material, center, size, sides=8, rows=4, shade=1):
        x, y, z = center
        w, h, d = size
        rings = []
        for j in range(rows + 1):
            latitude = math.pi * (j / rows - .5)
            r = math.cos(latitude)
            rings.append([(x + math.cos(i * math.tau / sides) * r * w, y + math.sin(latitude) * h,
                           z + math.sin(i * math.tau / sides) * r * d) for i in range(sides)])
        for j in range(rows):
            for i in range(sides):
                k = (i + 1) % sides
                lower, upper = rings[j], rings[j + 1]
                points = [lower[k], lower[i], upper[i], upper[k]]
                if j == 0:
                    points.pop(1)
                if j == rows - 1:
                    points.pop()
                self.face(material, points, shade * (.83 + .17 * j / rows))


class Glb:
    def __init__(self, palette=None):
        self.palette = {**PALETTE, **(palette or {})}
        self.binary = bytearray()
        self.data = {"asset": {"version": "2.0", "generator": "WallFlash Jungle Run"},
                     "scenes": [{"nodes": []}], "scene": 0, "nodes": [], "meshes": [],
                     "materials": [], "accessors": [], "bufferViews": [], "buffers": []}
        self.triangles = 0

    def accessor(self, rows, component, count, data_type, bounds=False, target=None):
        flat = [item for row in rows for item in row]
        stride = struct.calcsize(component)
        offset = len(self.binary)
        self.binary.extend(struct.pack(f"<{len(flat)}{component}", *flat))
        length = stride * len(flat)
        self.binary.extend(bytes((-len(self.binary)) % 4))
        view = {"buffer": 0, "byteOffset": offset, "byteLength": length}
        if target is not None:
            view["target"] = target
        accessor = {"bufferView": len(self.data["bufferViews"]), "componentType": {"f": 5126, "H": 5123, "B": 5121}[component],
                    "count": len(rows), "type": data_type}
        if component == "B":
            accessor["normalized"] = True
        if bounds:
            accessor["min"] = [min(row[i] for row in rows) for i in range(count)]
            accessor["max"] = [max(row[i] for row in rows) for i in range(count)]
        self.data["bufferViews"].append(view)
        self.data["accessors"].append(accessor)
        return len(self.data["accessors"]) - 1

    def node(self, name, shape=None, parent=None, position=None):
        entry = {"name": name}
        if shape:
            vertices, normals, colors, indices, lookup = [], [], [], [], {}
            for material, faces in shape.faces.items():
                rgb = color(self.palette[material])
                for points, normal, shade in faces:
                    vertex_color = tuple(round(max(0, min(1, c * shade)) * 255) for c in rgb) + (255,)
                    polygon = []
                    for point in points:
                        item = (point, normal, vertex_color)
                        if item not in lookup:
                            lookup[item] = len(vertices)
                            vertices.append(point)
                            normals.append(normal)
                            colors.append(vertex_color)
                        polygon.append(lookup[item])
                    for i in range(1, len(polygon) - 1):
                        indices.extend([(polygon[0],), (polygon[i],), (polygon[i + 1],)])
            self.triangles += len(indices) // 3
            entry["mesh"] = len(self.data["meshes"])
            self.data["meshes"].append({"primitives": [{
                "material": 0,
                "attributes": {"POSITION": self.accessor(vertices, "f", 3, "VEC3", True, 34962),
                               "NORMAL": self.accessor(normals, "f", 3, "VEC3", target=34962),
                               "COLOR_0": self.accessor(colors, "B", 4, "VEC4", target=34962)},
                "indices": self.accessor(indices, "H", 1, "SCALAR", target=34963),
            }]})
        if position:
            entry["translation"] = position
        index = len(self.data["nodes"])
        self.data["nodes"].append(entry)
        if parent is None:
            self.data["scenes"][0]["nodes"].append(index)
        else:
            self.data["nodes"][parent].setdefault("children", []).append(index)
        return index

    def animation(self, name, times, channels):
        time = self.accessor([(t,) for t in times], "f", 1, "SCALAR", True)
        animation = {"name": name, "samplers": [], "channels": []}
        for node, path, values in channels:
            output = self.accessor(values, "f", len(values[0]), "VEC4" if path == "rotation" else "VEC3")
            animation["channels"].append({"sampler": len(animation["samplers"]), "target": {"node": node, "path": path}})
            animation["samplers"].append({"input": time, "output": output})
        self.data.setdefault("animations", []).append(animation)

    def write(self, name, metallic=0):
        self.data["materials"] = [{"pbrMetallicRoughness": {"metallicFactor": metallic, "roughnessFactor": .47 if metallic else .83}}]
        self.data["buffers"] = [{"byteLength": len(self.binary)}]
        description = json.dumps(self.data, separators=(",", ":")).encode()
        description += b" " * (-len(description) % 4)
        contents = (struct.pack("<II", len(description), 0x4E4F534A) + description +
                    struct.pack("<II", len(self.binary), 0x004E4942) + self.binary)
        destination = OUTPUT / f"{name}.glb"
        destination.write_bytes(struct.pack("<III", 0x46546C67, 2, len(contents) + 12) + contents)
        return {"file": destination.name, "bytes": destination.stat().st_size, "triangles": self.triangles,
                "primitives": len(self.data["meshes"])}


def foliage(shape, rng, x, y, z, scale=1):
    for i in range(6):
        angle = i * math.tau / 6 + rng.random() * .3
        dx, dz = math.cos(angle), math.sin(angle)
        length = scale * rng.uniform(.58, 1.2)
        mid = (x + dx * length * .45, y + length * .68, z + dz * length * .45)
        end = (x + dx * length, y + length * .27, z + dz * length)
        root = (x, y, z)
        width = length * .2
        sides = [(mid[0] - dz * width, mid[1] - .1, mid[2] + dx * width),
                 (mid[0] + dz * width, mid[1] - .1, mid[2] - dx * width)]
        shape.face("leaf", [root, mid, sides[0]], .85 + rng.random() * .15)
        shape.face("fern", [sides[0], mid, end], .8 + rng.random() * .2)
        shape.face("fern", [root, sides[1], mid], .85)
        shape.face("leaf", [mid, sides[1], end], .95)


def tree(shape, rng, x, z, width, height):
    bend = rng.uniform(-.8, .8)
    shape.tube("bark", (x, -2.8, z), (x + bend, height * .55, z + .45), width, width * .64)
    shape.tube("bark", (x + bend, height * .55, z + .45), (x + bend * .35, height, z - .3), width * .64, width * .23)
    for i in range(3):
        angle = i * math.tau / 3 + rng.random()
        dx, dz = math.cos(angle), math.sin(angle)
        branch = (x + dx * width * 3, height * rng.uniform(.74, 1.04), z + dz * width * 3)
        shape.tube("bark", (x + bend, height * .44, z), branch, width * .42, width * .08, sides=5)
        shape.oval("leaf" if i % 2 else "darkleaf", branch, (width * 2.9, width * 1.6, width * 2.7),
                   shade=rng.uniform(.72, 1.12))
        root = (x + dx * width * 2.25, -2.8, z + dz * width * 2.25)
        shape.tube("bark", (x, -.35, z), root, width * .48, width * .1, sides=5)


def scenery(zone, fork, variant):
    ruins = zone == "ruins"
    rng = random.Random(741 + 299 * ruins + 17 * fork + 67 * variant)
    shape = Shape()
    shape.box("water", (0, -3.5, LENGTH / 2), (35, .18, LENGTH))
    for side in (-1, 1):
        for i in range(6):
            z = (i + .5) * LENGTH / 6
            x = side * rng.uniform(5.7, 7.9)
            shape.oval("shade", (x, -3.15, z), (3.4, 1.85, 3.5), rows=3, shade=rng.uniform(.72, .92))
            shape.oval("darkleaf", (x + side * .55, -2.06, z), (3.32, 1.02, 3.46), rows=3)
            foliage(shape, rng, x - side * 1.5, -1.33, z + .4, 1.3)
    for i in range(18):
        side = (-1) ** i
        x, z = side * rng.uniform(3.4, 13.5), rng.uniform(0, LENGTH)
        shape.oval("shade" if ruins else "stone", (x, -3.3, z), (rng.uniform(.5, 2.6), rng.uniform(.55, 2.2), rng.uniform(.7, 2.5)),
                   shade=rng.uniform(.6, .93))
        if i % 3 == 0:
            tree(shape, rng, x + side * 1.1, z, rng.uniform(.45, .78), rng.uniform(5.5, 10.7))
        foliage(shape, rng, x, -.48 if abs(x) < 5 else -1.9, z, rng.uniform(.7, 1.75))
    for i in range(25):
        x = rng.choice([-1, 1]) * rng.uniform(2.65, 12)
        shape.box("foam", (x, -3.39, rng.uniform(.2, LENGTH - .2)), (rng.uniform(.15, .7), .012, rng.uniform(.16, .95)), .65)
    for i in range(32):
        z = (i + .5) * LENGTH / 32
        # Two removable boards form real holes when a gap obstacle occupies a lane.
        if not fork and i in (15, 16):
            continue
        planks = [(-1.63, 1.56), (1.63, 1.56)] if fork and 7 < z < 19 else [(0, 4.96)]
        for x, width in planks:
            shape.box("stone" if ruins else "wood", (x, -.13, z), (width, .26, .79),
                      rng.uniform(.7, 1.06))
            for _ in range(2):
                shape.box("shade" if ruins else "bark", (x + rng.uniform(-width * .42, width * .42), .001, z + rng.uniform(-.26, .27)),
                          (rng.uniform(.14, .62), .006, .024), .67, rng.uniform(-.07, .07))
    for side in (-1, 1):
        for i in range(7):
            z = i * 4 + 1.15
            x = side * 2.57
            if ruins:
                shape.box("stone", (x, .26, z), (.45, .93, .68), .76)
                shape.box("fern", (x, .74, z), (.47, .1, .64), .69)
            else:
                shape.tube("bark", (x, -.36, z), (x, .67, z), .14, .13)
                shape.tube("rope", (x, .51, z), (x, .61, z), .157, .157)
            if i < 6:
                shape.tube("rope" if not ruins else "wood", (x, .52, z), (x, .41, z + 2), .037, sides=5)
                shape.tube("rope" if not ruins else "wood", (x, .41, z + 2), (x, .52, z + 4), .037, sides=5)
            if i % 2 == 0:
                foliage(shape, rng, x + side * .46, -.2, z, .7)
    if ruins:
        for side in (-1, 1):
            for level in range(5):
                shape.box("stone", (side * 3.12, level * .68 + .28, 20.7), (.78, .63, 1.04), rng.uniform(.61, .93))
        shape.box("stone", (0, 3.45, 20.7), (7.1, .59, 1.05), .8)
        shape.box("paint", (0, 3.11, 20.7), (5.2, .17, .61), .86)
        for i in range(3):
            shape.box("water", (5.68 + i * .15, -.4, 20.7 - i * .23), (.35, 5.9, .13), .86 + i * .07)
    if fork:
        for x in (-1.62, 1.62):
            shape.box("paint" if x < 0 else "fern", (x, .018, 7), (1.35, .04, .17))
        for z in (8.7, 13.7, 18.1):
            shape.box("rope", (0, -.16, z), (.23, .23, .38))
    return shape


def single(name, shape, metallic=0):
    glb = Glb()
    glb.node(name, shape)
    return glb.write(name, metallic)


def hazards():
    root = Shape()
    root.tube("bark", (-.73, .03, .16), (-.25, .36, -.06), .18, .23)
    root.tube("wood", (-.25, .36, -.06), (.75, .12, .18), .23, .12)
    root.tube("fern", (-.37, .51, -.04), (.34, .49, .048), .064, .035)
    beam = Shape()
    for x in (-.72, .72):
        beam.box("bark", (x, .82, 0), (.14, 1.66, .18))
    beam.box("wood", (0, 1.27, 0), (1.62, .39, .54))
    for x in (-.5, 0, .5):
        beam.box("paint", (x, 1.25, -.281), (.18, .28, .025), 1, .18)
    block = Shape()
    block.box("shade", (0, .47, 0), (1.46, .95, 1.1))
    block.box("stone", (0, .96, .03), (1.52, .19, 1.13))
    for x in (-.46, 0, .46):
        block.box("paint", (x, .6, -.571), (.14, .48, .045))
    gap = Shape()
    for side in (-1, 1):
        gap.box("paint", (0, .042, side * .87), (1.53, .058, .12))
        for x in (-.6, .56):
            gap.box("bark", (x, .11, side * .7), (.12, .27, .38), .7, side * .34)
    coin = Shape()
    coin.tube("wood", (0, 0, -.062), (0, 0, .062), .244, .244, sides=12)
    coin.tube("gold", (0, 0, -.076), (0, 0, .076), .209, .209, sides=12)
    coin.box("rope", (0, 0, -.081), (.15, .15, .016), 1, math.pi / 4)
    return [single(name, mesh, .23 if name == "coin" else 0)
            for name, mesh in [("root", root), ("beam", beam), ("block", block), ("gap", gap), ("coin", coin)]]


def deck(name, material):
    shape = Shape()
    for z, shade in ((-.40625, .87), (.40625, .94)):
        shape.box(material, (0, -.13, z), (1.655, .26, .79), shade)
        shape.box("shade", (.25, .001, z - .12), (.41, .006, .023), .66)
    return single(name, shape)


def runner(name, outfit):
    glb = Glb({"cloth": outfit})
    body = Shape()
    body.oval("cloth", (0, 1.15, 0), (.29, .37, .175))
    body.oval("pants", (0, .88, 0), (.25, .15, .17))
    body.oval("skin", (0, 1.63, 0), (.154, .19, .153), sides=10)
    body.tube("rope", (0, 1.71, 0), (0, 1.77, 0), .239, .195, sides=10)
    body.oval("wood", (0, 1.8, -.015), (.157, .112, .151), sides=10)
    body.box("bark", (0, 1.145, -.185), (.34, .43, .18))
    body.box("wood", (0, 1.27, -.291), (.31, .15, .058))
    body.box("paint", (0, 1.21, -.329), (.11, .075, .016))
    body.tube("rope", (-.17, 1.36, -.25), (.18, 1.38, -.25), .061)
    body.box("rope", (0, .989, -.268), (.26, .042, .043))
    rig = glb.node("Rig", body)
    arms, legs = [], []
    for side in (-1, 1):
        arm = Shape()
        arm.tube("cloth", (0, 0, 0), (side * .034, -.24, 0), .093, .078)
        arm.tube("skin", (side * .034, -.21, 0), (side * .047, -.392, .09), .073, .058)
        arm.oval("skin", (side * .05, -.405, .102), (.059, .071, .057))
        arms.append(glb.node(f"Arm{side}", arm, rig, (side * .268, 1.37, .018)))
        leg = Shape()
        leg.tube("pants", (0, 0, 0), (0, -.357, -.031), .108, .088)
        leg.tube("pants", (0, -.33, -.027), (0, -.675, -.064), .084, .071)
        leg.oval("bark", (0, -.737, .004), (.112, .09, .177))
        legs.append(glb.node(f"Leg{side}", leg, rig, (side * .13, .815, .006)))
    def rotation(angle):
        return (math.sin(angle / 2), 0, 0, math.cos(angle / 2))
    glb.animation("Run", [0, .16, .32, .48, .64],
                  [(node, "rotation", [rotation(angle * scale) for angle in (0, .79, 0, -.79, 0)])
                   for node, scale in zip(arms + legs, (.85, -.85, -1, 1))] +
                  [(rig, "translation", [(0, y, 0) for y in (0, .045, 0, .045, 0)]),
                   (rig, "rotation", [rotation(0)] * 5)])
    glb.animation("Jump", [0, .32, .82],
                  [(node, "rotation", [rotation(a) for a in (0, angle, 0)])
                   for node, angle in zip(arms + legs, (-.65, -.66, .75, -.48))] +
                  [(rig, "translation", [(0, 0, 0)] * 3), (rig, "rotation", [rotation(0)] * 3)])
    glb.animation("Slide", [0, .11, .67, .78],
                  [(rig, "translation", [(0, 0, 0), (0, -.49, .2), (0, -.49, .2), (0, 0, 0)]),
                   (rig, "rotation", [rotation(a) for a in (0, -1.22, -1.22, 0)])] +
                  [(node, "rotation", [rotation(0)] * 4) for node in arms + legs])
    return glb.write(name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw", action="store_true", help="Build uncompressed GLBs for comparison.")
    args = parser.parse_args()
    packer = shutil.which("gltfpack")
    if not args.raw and not packer:
        parser.error('Run: npx --yes --package gltfpack@1.3.0 -c "python scripts/build_jungle_run_assets.py"')
    OUTPUT.mkdir(parents=True, exist_ok=True)
    manifest = [single(f"{zone}{suffix}{variant}", scenery(zone, bool(suffix), variant))
                for zone in ("canopy", "ruins") for suffix in ("", "-fork") for variant in range(2)]
    manifest.extend(hazards())
    manifest.extend([deck("wood-deck", "wood"), deck("stone-deck", "stone")])
    for name, outfit in {"ranger": "76a764", "amber": "e79b4c", "river": "50b3ae", "orchid": "c087cc"}.items():
        manifest.append(runner(name, outfit))
    if not args.raw:
        with tempfile.TemporaryDirectory(prefix="jungle-run-") as scratch:
            for entry in manifest:
                path = OUTPUT / entry["file"]
                packed = Path(scratch) / path.name
                subprocess.run([packer, "-i", str(path), "-o", str(packed), "-c", "-ce", "ext",
                                "-kn", "-ac", "-af", "0"], check=True)
                data = packed.read_bytes()
                if b"EXT_meshopt_compression" not in data:
                    raise ValueError(f"No mesh compression in {path.name}")
                path.write_bytes(data)
                entry["rawBytes"] = entry["bytes"]
                entry["bytes"] = len(data)
    (OUTPUT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
