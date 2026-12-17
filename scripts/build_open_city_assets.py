"""Build the waterfront, its cover art, and original sound effects."""

import io
import json
import math
import random
import shutil
import struct
import wave
from collections import defaultdict
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "src/assets/game/open-city"
RUNTIME = OUT / "runtime/open-city"
SCENE_MODELS = OUT / "scene"
CITY = json.loads((ROOT / "src/Games/OpenCity/waterfront.json").read_text(encoding="utf-8"))
EXPANSION = json.loads((ROOT / "src/Games/OpenCity/expansion.json").read_text(encoding="utf-8"))
SUPERCARS = json.loads((ROOT / "src/Games/OpenCity/supercars.json").read_text(encoding="utf-8"))

BOX_FACES = (
    ((0, 3, 2, 1), (0, 0, -1), 0.76),
    ((4, 5, 6, 7), (0, 0, 1), 0.93),
    ((0, 4, 7, 3), (-1, 0, 0), 0.77),
    ((1, 2, 6, 5), (1, 0, 0), 0.88),
    ((3, 7, 6, 2), (0, 1, 0), 1.00),
    ((0, 1, 5, 4), (0, -1, 0), 0.53),
)
SURFACES = {
    "paint": (0, 0.78),
    "sports_paint": (0.34, 0.29),
    "road": (0, 0.91),
    "tile": (0, 0.76),
    "grass": (0, 0.92),
    "walls": (0, 0.81),
    "water": (0.18, 0.29),
    "glass": (0.62, 0.22),
    "car_window": (0.48, 0.19),
    "car_tail": (0.15, 0.31),
    "car_head": (0.12, 0.22),
    "car_carbon": (0.15, 0.48),
    "car_rubber": (0.0, 0.98),
    "car_paint": (0.42, 0.28),
    "metal": (0.48, 0.36),
    "lamp": (0, 0.42),
    "sign": (0, 0.66),
}
SIGNS = ("MARINA", "HARBOR CLUB", "MARKET", "OCEAN CAFE", "GALLERY", "PIER 04",
         "HARBOR GALLERIA", "DISPATCH", "INFORMATION", "ARCADE", "COFFEE", "FLIGHT PAD")
BUILDING_SIGNS = SIGNS
SIGNS += ("SOUTH BEACH",)
SIGN_ROWS = len(SIGNS)


def rgb(color):
    return tuple(bytes.fromhex(color.lstrip("#")))


def linear(value):
    value /= 255
    return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4


class Mesh:
    def __init__(self):
        self.faces = []

    def face(self, points, normal, color, material="paint", light=1, uv=None, vertex_normals=None):
        if uv is None:
            if abs(normal[1]) > 0.5:
                uv = [(x / 8, z / 8) for x, _, z in points]
            elif abs(normal[0]) > 0.5:
                uv = [(z / 8, -y / 8) for _, y, z in points]
            else:
                uv = [(x / 8, -y / 8) for x, y, _ in points]
        self.faces.append((points, normal, rgb(color), material, light, uv, vertex_normals))

    def box(self, x, y, z, width, height, depth, color, material="paint"):
        left, right = x - width / 2, x + width / 2
        near, far, top = z - depth / 2, z + depth / 2, y + height
        points = (
            (left, y, near), (right, y, near), (right, top, near), (left, top, near),
            (left, y, far), (right, y, far), (right, top, far), (left, top, far),
        )
        for indices, normal, light in BOX_FACES:
            self.face([points[index] for index in indices], normal, color, material, light)

    def road_mark(self, x, z, width, depth, color):
        left, right = x - width / 2, x + width / 2
        near, far = z - depth / 2, z + depth / 2
        y = 0.026
        self.face(((left, y, near), (left, y, far), (right, y, far), (right, y, near)), (0, 1, 0), color)

    def tube(self, bottom, top, start_radius, end_radius, color, material="paint", sides=9):
        for index in range(sides):
            a, b = (math.tau * (index + offset) / sides for offset in (0, 1))
            points = [
                (center[0] + math.sin(angle) * radius, center[1], center[2] + math.cos(angle) * radius)
                for center, radius, angle in ((bottom, start_radius, a), (bottom, start_radius, b),
                                              (top, end_radius, b), (top, end_radius, a))
            ]
            mid = (a + b) / 2
            self.face(points, (math.sin(mid), 0, math.cos(mid)), color, material, 0.86 + 0.12 * math.cos(mid))

    def sign(self, x, y, z, width, label, facing=1):
        height = width * 0.18
        row = SIGNS.index(label)
        top, bottom = (row + 0.08) / SIGN_ROWS, (row + 0.92) / SIGN_ROWS
        self.face(
            [(x - facing * width / 2, y, z), (x + facing * width / 2, y, z),
             (x + facing * width / 2, y + height, z), (x - facing * width / 2, y + height, z)],
            (0, 0, facing), "#ffffff", "sign", 1,
            [(0, bottom), (1, bottom), (1, top), (0, top)],
        )

    def write(self, name, unlit=False, chunk_size=None, parts=None, copies=None, output=RUNTIME):
        binary = bytearray()
        views, accessors, materials, images, textures = [], [], [], [], []
        meshes = defaultdict(list)
        batches = defaultdict(list)
        sources = [(None, self, None, None)] if parts is None else parts
        for part, geometry, _, _ in sources:
            for face in geometry.faces:
                points, _, _, surface, _, _, _ = face
                chunk = part
                if chunk_size:
                    xs, _, zs = zip(*points)
                    if max(xs) - min(xs) < chunk_size and max(zs) - min(zs) < chunk_size:
                        chunk = (math.floor(sum(xs) / len(xs) / chunk_size), math.floor(sum(zs) / len(zs) / chunk_size))
                batches[chunk, surface].append(face)

        def buffer_view(chunk, target=None):
            view = {"buffer": 0, "byteOffset": len(binary), "byteLength": len(chunk)}
            if target:
                view["target"] = target
            views.append(view)
            binary.extend(chunk)
            binary.extend(b"\0" * (-len(chunk) % 4))
            return len(views) - 1

        def attribute(values, width, positions=False):
            flattened = (value for vector in values for value in vector)
            chunk = struct.pack("<" + "f" * (len(values) * width), *flattened)
            accessor = {
                "bufferView": buffer_view(chunk, 34962), "componentType": 5126,
                "count": len(values), "type": f"VEC{width}",
            }
            if positions:
                axes = list(zip(*values))
                accessor.update(min=[min(axis) for axis in axes], max=[max(axis) for axis in axes])
            accessors.append(accessor)
            return len(accessors) - 1

        material_indices = {}
        for (chunk, surface), faces in batches.items():
            positions, normals, colors, uvs, indices = [], [], [], [], []
            for points, normal, color, _, light, uv, vertex_normals in faces:
                start = len(positions)
                positions.extend(points)
                normals.extend(vertex_normals or [normal] * len(points))
                tint = tuple(linear(v * light) for v in color)
                colors.extend([tint] * len(points))
                uvs.extend(uv)
                for index in range(1, len(points) - 1):
                    indices.extend((start, start + index, start + index + 1))

            if surface not in material_indices:
                metal, roughness = SURFACES[surface]
                pbr = {"metallicFactor": metal, "roughnessFactor": roughness}
                texture = texture_for(surface)
                if texture:
                    encoded = io.BytesIO()
                    texture.save(encoded, format="PNG", optimize=True)
                    images.append({"bufferView": buffer_view(encoded.getvalue()), "mimeType": "image/png"})
                    textures.append({"source": len(images) - 1, "sampler": 0})
                    pbr["baseColorTexture"] = {"index": len(textures) - 1}
                material = {"name": surface, "pbrMetallicRoughness": pbr}
                if surface == "lamp":
                    material["emissiveFactor"] = [0.65, 0.38, 0.13]
                elif surface == "car_paint":
                    material["extensions"] = {"KHR_materials_clearcoat": {"clearcoatFactor": 0.68, "clearcoatRoughnessFactor": 0.23}}
                elif surface == "car_head":
                    material["emissiveFactor"] = [0.39, 0.55, 0.68]
                elif surface == "car_tail":
                    material["emissiveFactor"] = [0.27, 0.007, 0.018]
                if unlit:
                    material.setdefault("extensions", {})["KHR_materials_unlit"] = {}
                material_indices[surface] = len(materials)
                materials.append(material)

            attrs = {
                "POSITION": attribute(positions, 3, True),
                "NORMAL": attribute(normals, 3),
            }
            if parts is None:
                attrs["COLOR_0"] = attribute(colors, 3)
                attrs["TEXCOORD_0"] = attribute(uvs, 2)
            else:
                packed_colors = bytes(value for color in colors for value in (*[round(channel * 255) for channel in color], 255))
                accessors.append({"bufferView": buffer_view(packed_colors, 34962), "componentType": 5121,
                                  "normalized": True, "count": len(colors), "type": "VEC4"})
                attrs["COLOR_0"] = len(accessors) - 1
            wide = len(positions) > 65535
            packed = struct.pack("<" + ("I" if wide else "H") * len(indices), *indices)
            accessors.append({"bufferView": buffer_view(packed, 34963), "componentType": 5125 if wide else 5123,
                              "count": len(indices), "type": "SCALAR"})
            meshes[chunk].append({"attributes": attrs, "indices": len(accessors) - 1, "material": material_indices[surface]})

        nodes = [{"mesh": index} for index in range(len(meshes))]
        roots = list(range(len(nodes)))
        if parts:
            mesh_ids = {part: i for i, part in enumerate(meshes)}
            node_ids = {part: i for i, (part, _, _, _) in enumerate(parts)}
            nodes, roots = [], []
            for index, (part, _, parent, position) in enumerate(parts):
                node = {"name": part}
                if part in mesh_ids:
                    node["mesh"] = mesh_ids[part]
                if position is not None:
                    node["translation"] = position
                nodes.append(node)
                if parent is None:
                    roots.append(index)
            for index, (_, _, parent, _) in enumerate(parts):
                if parent is not None:
                    nodes[node_ids[parent]].setdefault("children", []).append(index)
            for copy, original in (copies or {}).items():
                def clone(index):
                    node = dict(nodes[index])
                    node["name"] = copy + node["name"][len(original):]
                    children = node.pop("children", [])
                    target = len(nodes)
                    nodes.append(node)
                    if children:
                        node["children"] = [clone(child) for child in children]
                    return target
                roots.append(clone(node_ids[original]))
        gltf = {
            "asset": {"version": "2.0", "generator": "WallFlash Open City"},
            "scene": 0, "scenes": [{"nodes": roots}], "nodes": nodes,
            "meshes": [{"primitives": primitives} for primitives in meshes.values()], "materials": materials,
            "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(binary)}],
        }
        if textures:
            gltf.update(images=images, textures=textures, samplers=[{"magFilter": 9729, "minFilter": 9987}])
        extensions = sorted({extension for material in materials for extension in material.get("extensions", {})})
        if extensions:
            gltf["extensionsUsed"] = extensions
        document = json.dumps(gltf, separators=(",", ":")).encode()
        document += b" " * (-len(document) % 4)
        (output / f"{name}.glb").write_bytes(
            struct.pack("<4sII", b"glTF", 2, 28 + len(document) + len(binary))
            + struct.pack("<I4s", len(document), b"JSON") + document
            + struct.pack("<I4s", len(binary), b"BIN\0") + binary
        )


def texture_for(surface):
    if surface == "sign":
        image = Image.new("RGB", (512, SIGN_ROWS * 96), "#202632")
        draw = ImageDraw.Draw(image)
        font = ImageFont.load_default(size=49)
        for index, name in enumerate(SIGNS):
            y = index * 96
            draw.rounded_rectangle((4, y + 6, 509, y + 89), radius=12, fill="#253753", outline="#c99c59", width=3)
            draw.text((256, y + 48), name, fill="#fff0c4", font=font, anchor="mm")
        return image
    if surface not in {"road", "tile", "grass", "walls", "water"}:
        return None
    randomizer = random.Random(154)
    pixels = []
    for y in range(192):
        for x in range(192):
            fine = randomizer.uniform(-18, 18)
            broad = 9 * math.sin(x * math.tau / 192) * math.cos(y * math.tau / 96)
            value = 218 + fine + broad
            if surface == "tile":
                if y % 32 < 2 or (x + (y // 32 % 2) * 24) % 48 < 2:
                    value -= 47
            elif surface == "water":
                value = 224 + 19 * math.sin(y * math.tau / 16 + 1.4 * math.sin(x * math.tau / 64)) + fine * 0.22
            elif surface == "walls":
                value = 234 + fine * 0.55 + broad
            elif surface == "grass":
                value = 218 + fine * 1.5 + broad * 1.4
            value = max(0, min(255, round(value)))
            pixels.append((value, value, value))
    image = Image.new("RGB", (192, 192))
    image.putdata(pixels)
    return image


def palm(mesh, x, y, z, size, phase):
    last = (x, y, z)
    for segment in range(1, 7):
        progress = segment / 6
        point = (x + math.sin(phase) * 0.98 * size * progress ** 2, y + 5.8 * size * progress,
                 z + math.cos(phase) * 0.98 * size * progress ** 2)
        mesh.tube(last, point, size * (0.22 - 0.10 * (segment - 1) / 6), size * (0.22 - 0.10 * progress),
                  "#b18b61" if segment % 2 else "#a77a52")
        last = point
    for frond in range(10):
        angle = phase + frond * math.tau / 10
        dx, dz = math.sin(angle), math.cos(angle)
        length = size * (2.18 + (frond % 4) * 0.24)
        arch = 1.0 + (frond % 3) * 0.21

        def leaf(t, side=0, droop=0):
            return (last[0] + dx * length * t + dz * side,
                    last[1] + size * (arch * math.sin(math.pi * t) - 0.65 * t) - droop,
                    last[2] + dz * length * t - dx * side)

        for part in range(7):
            t = 0.09 + part * 0.12
            for side in (-1, 1):
                width = side * length * math.sin(math.pi * t) * 0.26
                points = [leaf(t), leaf(t + 0.055), leaf(t + 0.15, width, length * 0.08)]
                if side < 0:
                    points.reverse()
                mesh.face(points, (0, 1, 0), ("#416b3b", "#5b8747", "#719955", "#4e7d41")[(part + frond) % 4])
                mesh.face(points[::-1], (0, -1, 0), "#435e35")


def make_coast(mesh):
    coast = CITY["coast"]
    beach = coast["beach"]
    west, east, north, south = (beach[k] for k in ("west", "east", "north", "south"))
    mesh.box((west + east) / 2, -0.035, (north + south) / 2, east - west, .046, south - north, "#e5ca94", "tile")
    mesh.box(east - 4, -0.069, (north + south) / 2, 8, .082, south - north, "#c8aa75", "tile")
    road = [(point["x"], point["z"]) for point in coast["road"]]

    def edge(index, width, height):
        x, z = road[index]
        a, b = road[max(0, index - 1)], road[min(len(road) - 1, index + 1)]
        dx, dz = b[0] - a[0], b[1] - a[1]
        scale = width / math.hypot(dx, dz)
        return x + dz * scale, height, z - dx * scale

    for index in range(len(road) - 1):
        def strip(left, right, height, color):
            mesh.face([edge(index, left, height), edge(index + 1, left, height),
                       edge(index + 1, right, height), edge(index, right, height)], (0, 1, 0), color)
        strip(-6.45, 6.45, .029, "#d2bd98")
        strip(-5.65, 5.65, .035, "#454c52")
        strip(-5.49, -5.32, .041, "#ede4cc")
        strip(5.32, 5.49, .041, "#ede4cc")
        if index % 2 == 0:
            strip(-.095, .095, .041, "#e6be64")
    for index in range(18):
        z = north + 5 + index * 9.3
        palm(mesh, 67 + (index % 3) * 3, .018, z, .72 + (index % 5) * .08, index * 2.3)
        mesh.box(79, .016, z, 2.1, .08, .86, "#b47550")
        mesh.box(east + 1.0 + math.sin(index) * .6, -.39, z, 2.1, .008, 5.4, "#acc5b4", "water")
    mesh.sign(58, 2.9, 291, 7.8, "SOUTH BEACH", facing=-1)
    mesh.box(49, .02, 290, .19, 3.1, .19, "#576470", "metal")
    mesh.box(67, .02, 290, .19, 3.1, .19, "#576470", "metal")


def broadleaf(mesh, x, y, z, size, phase):
    trunk = (x + .23 * size, y + 3.2 * size, z + .13 * size)
    mesh.tube((x, y, z), trunk, .29 * size, .13 * size, "#735941", sides=7)
    for i in range(5):
        angle = phase + i * math.tau / 5
        head = (trunk[0] + math.sin(angle) * size * 1.12, trunk[1] + size * (0.7 + i % 3 * .25),
                trunk[2] + math.cos(angle) * size * 1.12)
        mesh.tube(trunk, head, .095 * size, .036 * size, "#806348", sides=5)
        for level, radius, rise in ((0, .76, -.42), (1, 1.13, 0), (2, .82, .59)):
            origin = (head[0], head[1] + rise * size, head[2])
            for side in range(7):
                a, b = (angle + math.tau * n / 7 for n in (side, side + 1))
                points = [(origin[0] + math.sin(t) * radius * size, origin[1], origin[2] + math.cos(t) * radius * size)
                          for t in (a, b)]
                tip = (origin[0], origin[1] + .62 * size, origin[2])
                mesh.face([points[0], points[1], tip], (math.sin(a) * .6, .8, math.cos(a) * .6),
                          ("#536a38", "#657e43", "#7c9451")[(i + level + side) % 3])


def make_highlands(mesh):
    data = json.loads((ROOT / "src/Games/OpenCity/highlands.json").read_text())
    west, north, step, heights = (data[key] for key in ("west", "north", "step", "heights"))
    rng = random.Random(863)

    def elevation(x, z):
        col, row = (x - west) / step, (z - north) / step
        i, j = math.floor(col), math.floor(row)
        if not (0 <= j < len(heights) - 1 and 0 <= i < len(heights[j]) - 1):
            return 0
        u, v = col - i, row - j
        a, b = heights[j][i:i+2]
        c, d = heights[j+1][i:i+2]
        if u + v <= 1:
            return a + (b - a) * u + (c - a) * v
        return d + (c - d) * (1 - u) + (b - d) * (1 - v)

    def surface(points, color, material):
        a, b, c = points[:3]
        ux, uy, uz = (m - n for m, n in zip(b, a))
        vx, vy, vz = (m - n for m, n in zip(c, a))
        normal = (uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
        size = math.hypot(*normal)
        mesh.face(points, tuple(v / size for v in normal), color, material)

    for j in range(len(heights) - 1):
        for i in range(len(heights[j]) - 1):
            x, z = west + step * i, north + step * j
            a, b = (x, heights[j][i], z), (x + step, heights[j][i+1], z)
            c, d = (x, heights[j+1][i], z + step), (x + step, heights[j+1][i+1], z + step)
            for triangle in ((a, c, b), (b, c, d)):
                ys = [point[1] for point in triangle]
                rock = max(ys) - min(ys) > step * .54
                color = rng.choice(("#76766c", "#858474", "#77796d") if rock else
                                   ("#718362", "#758565", "#788869", "#7b8869"))
                surface(triangle, color, "tile" if rock else "grass")

    for road in data["roads"]:
        points = [(point["x"], point["z"]) for point in road["points"]]

        def edge(i, lateral, offset):
            x, z = points[i]
            a, b = points[max(0, i - 1)], points[min(len(points) - 1, i + 1)]
            dx, dz = b[0] - a[0], b[1] - a[1]
            scale = lateral / math.hypot(dx, dz)
            x, z = x + dz * scale, z - dx * scale
            return x, elevation(x, z) + offset, z

        for i in range(len(points) - 1):
            half = road["width"] / 2
            for left, right, color, offset in (
                    (-half, half, "#4d5051", .28),
                    (-half + .25, -half + .36, "#dedacd", .295),
                    (half - .36, half - .25, "#dedacd", .295)):
                a, b = edge(i, left, offset), edge(i + 1, left, offset)
                c, d = edge(i + 1, right, offset), edge(i, right, offset)
                surface((a, b, c), color, "road")
                surface((a, c, d), color, "road")

        for _ in range(120):
            x, z = rng.uniform(-396, -175), rng.uniform(284, 712)
            height = elevation(x, z)
            if height < 6 or any(math.hypot(px - x, pz - z) < 11 for px, pz in points):
                continue
            broadleaf(mesh, x, height - .12, z, rng.uniform(.65, 1.4), rng.random() * math.tau)


def building(mesh, data, index):
    x, z, w, d, h = (data[key] for key in ("x", "z", "width", "depth", "height"))
    glass = data["style"] == "glass"
    base, roof = (("#6c7b82", "#aec1c7") if glass else ("#5b524d", "#f0d5b2"))
    mesh.box(x, 0.18, z, w, 0.85, d, base, "walls")
    mesh.box(x, 0.97, z, w - 0.04, h - 0.97, d - 0.04, data["color"], "walls")
    mesh.box(x, h, z, w + 0.36, 0.33, d + 0.36, roof)
    mesh.box(x, h + 0.33, z - d * 0.12, w * 0.72, 0.83 if glass else 0.56, d * 0.63, data["color"], "walls")
    for offset in (-0.21, 0.21):
        mesh.box(x + offset * w, h + 1.10, z, 1.35, 0.50, 1.64, "#72868d", "metal")
        mesh.box(x + offset * w, h + 1.61, z, 0.98, 0.10, 1.18, "#9cabb0", "metal")
    floor_height = 2.9 if glass else 2.6
    floor = 0
    y = 1.24
    while y < h - 1.7:
        window = ("#497888", "#578ca0", "#7293a2", "#2a445a")[(floor + index) % 4]
        if glass:
            band_height = min(2.40, h - y - 0.15)
            mesh.box(x, y, z, w + 0.04, band_height, d + 0.04, window, "glass")
            mesh.box(x, y + band_height, z, w + 0.18, 0.12, d + 0.18, "#bac7c8", "metal")
            for shift in (-0.34, -0.17, 0.0, 0.17, 0.34):
                mesh.box(x + w * shift, y, z, 0.043, band_height, d + 0.092, "#8ca8b4", "metal")
                mesh.box(x, y, z + d * shift, w + 0.092, band_height, 0.043, "#8ca8b4", "metal")
        else:
            count = max(3, round(w / 2.7))
            for column in range(count):
                wx = x - w / 2 + (column + 0.5) * w / count
                color = "#c89558" if (column * 3 + floor + index) % 11 == 1 else window
                mesh.box(wx, y + 0.23, z, min(1.42, w / count * 0.64), 1.52, d + 0.055, color, "glass")
                mesh.box(wx, y + 0.16, z, min(1.63, w / count * 0.77), 0.12, d + 0.22, roof)
            for shift in (-0.32, 0, 0.32):
                mesh.box(x, y + 0.21, z + d * shift, w + 0.06, 1.52, 1.36, window, "glass")
            mesh.box(x, y - 0.08, z, w + 0.14, 0.13, d + 0.15, roof)
        y += floor_height
        floor += 1
    mesh.box(x, 0.20, z + d / 2, w * 0.47, 2.26, 0.16, "#274351", "glass")
    for column in (-1, 0, 1):
        mesh.box(x + column * w * 0.16, 0.22, z + d / 2 + 0.12, 0.14, 2.3, 0.13, roof)
    if not glass:
        mesh.box(x, 2.38, z + d / 2 + 0.49, w * 0.78, 0.22, 1.12, ("#bb5f48", "#406a69", "#c68852")[index % 3])
        mesh.sign(x, 2.80, z + d / 2 + 0.11, min(5.2, w * 0.6), BUILDING_SIGNS[index % len(BUILDING_SIGNS)])


def build_harbor(mesh):
    harbor = CITY["harbor"]
    west, east, north, south = (harbor["mall"][key] for key in ("west", "east", "north", "south"))
    center = (west + east) / 2
    depth = south - north
    box = mesh.box
    for index, barrier in enumerate(harbor["barriers"]):
        x, z, width, span, height = (barrier[key] for key in ("x", "z", "width", "depth", "height"))
        if index < 5:
            box(x, 0.18, z, width, height - 0.18, span, "#ccccb9" if index < 3 else "#294752", "walls")
        elif 6 < index < 11:
            box(x, 0.18, z, width, height - 0.18, span, "#47616b" if index == 7 else "#9d7358")
            box(x, height - 0.03, z, width + 0.11, 0.08, span + 0.11, "#e8c99c")
    box(center, 0.134, (north + south) / 2, east - west, 0.056, depth, "#ddd3be", "tile")
    box(center, 6.8, (north + south) / 2, east - west + 0.9, 0.34, depth + 1.05, "#637d83")
    box(center, 3.7, north, east - west + 0.45, 3.12, 0.36, "#3e6875", "glass")
    box(center, 3.45, north - 0.85, 18.8, 0.25, 2.14, "#babbab")
    mesh.sign(center, 4.28, north - 0.23, 12.6, "HARBOR GALLERIA", facing=-1)
    for x in range(10, 53, 4):
        box(x, 3.8, north - 0.23, 0.10, 2.75, 0.10, "#8aaeb0", "metal")
    for x in (26.7, 36.3):
        box(x, 0.18, north - 0.16, 0.2, 3.2, 0.19, "#a6bbc1", "metal")
        box(x, 2.96, north - 0.22, 0.16, 0.19, 0.29, "#ffdab1", "lamp")
    for x in (17.5, 29, 42, 49.5):
        for z in (-43.3, -34):
            box(x, 6.55, z, 3.0, 0.10, 0.35, "#ffd6a2", "lamp")
    for x, z in ((22, -38.5), (41.7, -39)):
        box(x, 1.2, z, 3.4, 0.12, 1.33, "#7dbd98", "grass")
        for offset in (-1.15, 0.0, 1.15):
            palm(mesh, x + offset, 1.33, z, 0.40, offset)
    north_counter = harbor["counter"]["z"] + 1.1
    mesh.sign(center, 1.68, north_counter - 0.03, 5.25, "INFORMATION", facing=-1)
    box(46.8, 0.188, -45.12, 7.1, 0.018, 4.9, "#304475", "tile")
    box(47, 2.28, -47.57, 7.5, 0.13, 0.18, "#4ebdf1", "lamp")
    mesh.sign(46.8, 2.51, -47.52, 5.85, "ARCADE")
    for x, glow in ((45.1, "#54e5bb"), (47.5, "#f6ca69"), (49.6, "#f481bb")):
        box(x, 0.18, -46.24, 1.12, 1.62, 1.15, "#283148", "sports_paint")
        box(x, 0.99, -45.62, 0.94, 0.11, 0.43, "#535d81")
        box(x, 1.17, -45.64, 0.82, 0.47, 0.06, glow, "lamp")
        for offset in (-0.23, 0.05, 0.23):
            box(x + offset, 1.10, -45.50, 0.10, 0.04, 0.10, glow, "lamp")
        box(x, 1.72, -46.25, 1.10, 0.16, 1.17, glow)
    box(18.7, 0.18, -46.1, 6.3, 0.88, 1.25, "#a77354")
    box(18.7, 1.06, -46.1, 6.41, 0.065, 1.34, "#e8bd85")
    box(17.3, 1.13, -46.17, 0.68, 0.48, 0.59, "#59646e", "metal")
    mesh.sign(18.7, 2.35, -47.47, 5.0, "COFFEE")
    for x in (17.6, 22):
        box(x, 0.20, -43.75, 0.67, 0.28, 0.62, "#867c94")
    ramp = harbor["ramp"]
    left, right, start, end, rise = (ramp[key] for key in ("west", "east", "north", "south", "rise"))
    normal = (0, (end - start) / math.hypot(end - start, rise), -rise / math.hypot(end - start, rise))
    mesh.face(((left, 0.18, start), (left, 0.18 + rise, end), (right, 0.18 + rise, end),
               (right, 0.18, start)), normal, "#ad9d87", "tile")
    box(center, 0.18 + rise - 0.22, (south + end) / 2, east - west, 0.22, south - end, "#aaa691", "tile")
    for i in range(13):
        z = start + (end - start) * i / 12
        floor = 0.18 + rise * i / 12
        box(14.54, floor, z, 0.10, 0.98, 0.10, "#344b57", "metal")
        if i < 12:
            box(14.54, floor + 0.72, z + (end - start) / 24, 0.105, 0.20, (end - start) / 12 + 0.03, "#79969c", "metal")
    box(34.2, 0.18 + rise + 0.81, end, 39.4, 0.075, 0.09, "#637f8d", "metal")
    for x in range(15, 54, 2):
        box(x, 0.18 + rise, end, 0.075, 0.88, 0.08, "#344b57", "metal")
    bay = harbor["bay"]
    box(bay["x"], 0.107, bay["z"], 3.6, 0.068, 7.4, "#3c5d60")
    for dx in (-1.67, 1.67):
        box(bay["x"] + dx, 0.19, bay["z"], 0.10, 0.018, 7.4, "#9be5d0")
    for dz in (-3.6, 3.6):
        box(bay["x"], 0.19, bay["z"] + dz, 3.4, 0.018, 0.10, "#9be5d0")
    for z in range(50, 61):
        mesh.road_mark(-31, z, 3.3, 0.38, "#dddcc8")
    dispatch = harbor["dispatch"]
    box(dispatch["x"], 2.65, dispatch["z"] + 1.4, 4.2, 0.24, 2.7, "#9b604d")
    mesh.sign(dispatch["x"], 2.18, dispatch["z"] + 0.55, 3.1, "DISPATCH", facing=-1)


def make_city():
    mesh = Mesh()
    box = mesh.box
    rng = random.Random(332)
    west, east, north, south = (CITY["bounds"][key] for key in ("west", "east", "north", "south"))
    city_end = CITY["coast"]["startZ"]
    middle = (west + east) / 2
    mid_z = (north + south) / 2
    box(middle, -0.52, mid_z, east - west, 0.49, south - north, "#8c8977", "tile")
    box(middle, -0.018, (city_end + south) / 2, east - west, .026, south - city_end, "#889273", "grass")
    box(222, -0.62, mid_z, 276, 0.23, south - north + 135, "#3986a0", "water")
    box(middle, -0.29, south + 33, east - west + 50, 0.21, 66, "#606b69", "grass")
    box(west - 22, -0.26, mid_z, 44, 0.20, south - north, "#657665", "grass")
    box(middle, -0.29, north - 28, east - west + 50, 0.21, 56, "#606b69", "grass")
    half = CITY["roadWidth"] / 2
    for z in CITY["streetsZ"]:
        box((west + 75) / 2, -0.025, z, 75 - west, 0.031, half * 2, "#4e5156", "road")
        for x in range(west + 4, 74, 4):
            if all(abs(x - crossing) > 10 for crossing in CITY["streetsX"]):
                for strip in (-0.11, 0.11):
                    mesh.road_mark(x, z + strip, 2.4, 0.092, "#e9ba65")
    for x in CITY["streetsX"]:
        box(x, -0.025, (north + city_end) / 2, half * 2, 0.030, city_end - north, "#4e5156", "road")
        for z in range(north + 3, city_end - 2, 4):
            if all(abs(z - crossing) > 10 for crossing in CITY["streetsZ"]):
                for strip in (-0.11, 0.11):
                    mesh.road_mark(x + strip, z, 0.092, 2.4, "#e9ba65")
        for z in CITY["streetsZ"]:
            if not (-192 <= x <= 64 and -110 <= z <= 110):
                continue
            for side in (-1, 1):
                for stripe in range(-4, 5):
                    mesh.road_mark(x + stripe * 0.9, z + side * 7.0, 0.44, 2.2, "#dddcc8")
                    mesh.road_mark(x + side * 7.0, z + stripe * 0.9, 2.2, 0.44, "#dddcc8")
    for district in CITY["districts"]:
        left, right, top, bottom = (district[key] for key in ("minX", "maxX", "minZ", "maxZ"))
        box((left + right) / 2, 0, (top + bottom) / 2, right - left, 0.18, bottom - top, "#b1a88f", "tile")
        for x, z in ((left + 1.1, bottom - 1.1), (right - 1.1, bottom - 1.1),
                     (right - 1.1, top + 1.1), (left + 1.1, top + 1.1)):
            box(x, 0.18, z, 0.20, 4.1, 0.2, "#435660", "metal")
            box(x, 4.03, z - 0.36, 0.18, 0.19, 0.94, "#435660", "metal")
            box(x, 4.01, z - 0.76, 0.42, 0.18, 0.52, "#ffe1a3", "lamp")
        for x in range(int(left) + 5, int(right) - 3, 11):
            if district["name"] != "Glass Quarter" or x % 2:
                tree = broadleaf if x < 0 and (int(x) % 3) != 0 else palm
                tree(mesh, x, 0.18, bottom - 4.5, rng.uniform(0.75, 1.12), rng.uniform(0, math.tau))
    for index, data in enumerate(CITY["buildings"]):
        building(mesh, data, index)
    build_harbor(mesh)

    for park in CITY["parks"][1:]:
        x, z, width, depth = (park[key] for key in ("x", "z", "width", "depth"))
        box(x, 0.18, z, width, 0.05, depth, "#728a60", "grass")
        box(x, 0.24, z, width, 0.025, 2.7, "#c4baa2", "tile")
        box(x, 0.24, z, 2.7, 0.025, depth, "#c4baa2", "tile")
        for dx in (-width * 0.35, width * 0.35):
            for dz in (-depth * 0.33, depth * 0.33):
                palm(mesh, x + dx, 0.24, z + dz, rng.uniform(0.85, 1.15), rng.uniform(0, math.tau))
                box(x + dx * 0.72, 0.24, z + dz * 0.30, 2.4, 0.45, 0.55, "#a97749")

    # A landscaped waterfront park, with paths around the fountain and staggered beds.
    box(28, 0.18, 30, 34, 0.055, 27, "#77925d", "grass")
    box(28, 0.24, 29, 35, 0.022, 3.6, "#c4baa2", "tile")
    box(28, 0.24, 30, 4.0, 0.024, 26, "#c4baa2", "tile")
    for x, z in ((17, 22), (18, 37), (40, 21), (38, 39), (13, 29), (49, 38)):
        palm(mesh, x, 0.24, z, rng.uniform(0.75, 1.10), rng.uniform(0, math.tau))
        box(x, 0.21, z, 3.1, 0.16, 1.5, "#56754b", "grass")
        for offset in (-1.1, -0.4, 0.5, 1.05):
            box(x + offset, 0.37, z - 0.36, 0.22, 0.24, 0.22, rng.choice(("#dd7860", "#e8bd65", "#b08db5")))
    for x in (20, 36):
        for z in (25.3, 33.0):
            box(x, 0.22, z, 2.2, 0.45, 0.54, "#a97749")
            box(x, 0.58, z - 0.25, 2.2, 0.35, 0.11, "#ac8057")
            for offset in (-0.82, 0.82):
                box(x + offset, 0.22, z, 0.10, 0.50, 0.54, "#54666b", "metal")
    mesh.tube((28, 0.24, 29), (28, 0.76, 29), 3.75, 3.76, "#dac2a5", "walls", sides=22)
    for index in range(22):
        a = index * math.tau / 22
        b = (index + 1) * math.tau / 22
        mesh.face([(28, 0.78, 29), (28 + math.sin(a) * 3.68, 0.78, 29 + math.cos(a) * 3.68),
                   (28 + math.sin(b) * 3.68, 0.78, 29 + math.cos(b) * 3.68)], (0, 1, 0), "#72a6af", "water")
    mesh.tube((28, 0.76, 29), (28, 1.95, 29), 0.58, 0.24, "#d8c3ae", sides=12)
    mesh.tube((28, 1.27, 29), (28, 1.49, 29), 0.35, 1.13, "#d6bea7", sides=16)
    mesh.tube((28, 1.54, 29), (28, 2.36, 29), 0.09, 0.033, "#a4d8e2", "water", sides=8)

    box(77.5, -0.05, (north + city_end) / 2, 13, 0.23, city_end - north, "#bda686", "tile")
    pad = CITY["publicHelipad"]
    wall_start = north
    for access in (*CITY["water"]["accessZ"], city_end + 3):
        wall_end = access - 3
        box(83.9, -0.25, (wall_start + wall_end) / 2, 0.35, 0.65, wall_end - wall_start, "#ddcbb9")
        wall_start = access + 3
    for z in range(north + 6, city_end - 5, 6):
        if any(abs(z + 3 - access) < 6 for access in CITY["water"]["accessZ"]):
            continue
        box(83.75, 0.4, z, 0.15, 1.16, 0.15, "#55686e", "metal")
        if z < city_end - 6:
            box(83.75, 1.50, z + 3, 0.08, 0.08, 6.03, "#8c9da0", "metal")
            box(83.75, 1.06, z + 3, 0.055, 0.06, 6.03, "#819297", "metal")
        if z % 12 == 0 and abs(z - pad["z"]) > 8:
            palm(mesh, 76.7, 0.18, z, rng.uniform(0.8, 1.15), rng.uniform(0, math.tau))
    for z in CITY["water"]["accessZ"]:
        for step in range(5):
            box(82.5 + step * 0.8, -0.47, z, 0.82, 0.64 - step * 0.12, 4.8, "#b9b4a2", "tile")
    box(129.5, -0.43, -146, 33, .61, 34, "#8fa67d", "grass")
    box(116, -.38, -142, 9, .54, 4.4, "#bca88e", "tile")
    mesh.tube((137, .18, -150), (137, 6.2, -150), 1.9, 1.42, "#ebdfce", "walls", sides=18)
    mesh.tube((137, 6.1, -150), (137, 7.0, -150), 1.58, 1.58, "#ffe3a5", "lamp", sides=16)
    mesh.tube((137, 7.0, -150), (137, 8.6, -150), 1.75, .2, "#b95d53", sides=16)
    for x, z in ((77, 104), (-307, -99), (129, -145), (pad["x"], pad["z"])):
        y = .18 if x > 71 else 0.006
        box(x, y - .04, z, 10.1, .053, 10.1, "#556362")
        for dx in (-2.0, 2.0):
            box(x + dx, y + .015, z, .51, .018, 5.0, "#f5d88b")
        box(x, y + .015, z, 4.0, .018, .53, "#f5d88b")
        if z == pad["z"]:
            for dx in (-4.55, 4.55):
                for dz in (-4.55, 4.55):
                    box(x + dx, y + 0.02, z + dz, 0.24, 0.10, 0.24, "#66e8d8", "lamp")
            for dx in (-1.92, 1.92):
                box(x + dx, y, z - 5.12, 0.09, 1.8, 0.09, "#637b7c", "metal")
            box(x, y + 1.06, z - 5.12, 4.7, 0.73, 0.12, "#325561", "sports_paint")
            mesh.sign(x, 1.31, z - 5.05, 4.5, "FLIGHT PAD")
    for x, z in ((99, 23), (103, -28), (113, 52)):
        box(x, -0.17, z, 3.4, 0.72, 9.5, "#e2d8c1", "paint")
        box(x, 0.37, z - 0.86, 2.6, 0.47, 4.6, "#556e7a", "glass")
        box(x, 0.83, z - 1.03, 2.68, 0.18, 4.7, "#e6d6b6")
        box(x, 0.71, z - 2.1, 0.10, 3.35, 0.12, "#b8c4cc", "metal")
        mesh.face(((x, 1.1, z - 2.1), (x + 2.25, 1.1, z - 2.1), (x, 3.9, z - 2.1)), (0, 0, 1), "#ddd5bb", "walls")
    for x in range(west - 20, 60, 24):
        for z in (north - 18, south + 17):
            box(x, -0.1, z + rng.uniform(-6, 6), rng.uniform(6, 13), rng.uniform(11, 29), 8, "#778992", "walls")
    make_coast(mesh)
    make_highlands(mesh)
    return mesh


def make_checkpoint():
    mesh = Mesh()
    for x in (-2.55, 2.55):
        mesh.box(x, 0.024, 0, 0.32, 0.14, 5.64, "#75f3d8")
        mesh.tube((x, 0.04, 0), (x, 4.25, 0), 0.19, 0.12, "#6bffdb")
    for z in (-2.72, 2.72):
        mesh.box(0, 0.024, z, 5.0, 0.14, 0.26, "#75f3d8")
    mesh.box(0, 4.20, 0, 5.3, 0.17, 0.23, "#6dffda")
    return mesh


def supercar_parts(style):
    key = style["id"]
    family, paint, accent = style["family"], style["paint"], style["accent"]
    length, width, roof = style["length"], style["width"], style["roof"]
    half_l, half_w = length / 2, width / 2
    wheel_radius = 0.335
    rear_axle, front_axle = -length * 0.283, length * 0.267
    chassis = Mesh()

    def vector(a, b):
        return tuple(to - origin for origin, to in zip(a, b))

    def normal(a, b):
        cross = (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
        size = math.hypot(*cross)
        return tuple(value / size for value in cross) if size else (0, 1, 0)

    def panel(mesh, points, color, surface, vertex_normals=None):
        n = normal(vector(points[0], points[1]), vector(points[0], points[2]))
        mesh.face(points, n, color, surface, vertex_normals=vertex_normals)

    def exterior(rings, material, smooth=False, roof_panels=False):
        size = len(rings[0])
        gradients = []
        if smooth:
            for r, ring in enumerate(rings):
                gradients.append([
                    normal(vector(ring[(i - 1) % size], ring[(i + 1) % size]),
                           vector(rings[max(0, r - 1)][i], rings[min(r + 1, len(rings) - 1)][i]))
                    for i in range(size)
                ])
        panel(chassis, tuple(reversed(rings[0])), paint if smooth else "#233740", material)
        panel(chassis, rings[-1], paint if smooth else "#233740", material)
        for r, (rear, front) in enumerate(zip(rings, rings[1:])):
            for i in range(size):
                j = (i + 1) % size
                painted_roof = roof_panels and i in (2, 3) and 0 < r < len(rings) - 2
                shade = paint if smooth or painted_roof else "#243b47"
                surface = "car_paint" if painted_roof else material
                if smooth and i in (0, 1, size - 1):
                    shade, surface = "#27313c", "car_carbon"
                normals = None if not smooth else (gradients[r][i], gradients[r][j], gradients[r + 1][j], gradients[r + 1][i])
                panel(chassis, (rear[i], rear[j], front[j], front[i]), shade, surface, normals)

    # Width, shoulder height and front overhang vary by silhouette.
    nose, tail, hood, lip, glass_width = {
        "tourer": (0.73, 0.91, 0.75, 0.56, 0.72),
        "longtail": (0.61, 0.75, 0.65, 0.45, 0.62),
        "track": (0.79, 0.94, 0.69, 0.41, 0.59),
        "prototype": (0.81, 0.86, 0.55, 0.35, 0.48),
        "wedge": (0.76, 0.98, 0.66, 0.40, 0.54),
        "sculpted": (0.70, 0.85, 0.71, 0.49, 0.64),
    }[family]
    profile = [
        (-1.00, tail * 0.94, 0.57), (-0.89, tail, 0.68), (-0.67, 1.00, 0.81),
        (-0.55, 1.01, 0.85), (-0.37, 0.96, 0.78), (-0.16, 0.89, 0.72),
        (0.10, 0.91, 0.70), (0.32, 0.95, hood + 0.04), (0.54, 1.00, hood + 0.09),
        (0.68, 0.98, hood + 0.06), (0.81, 0.94 if family == "wedge" else 0.87, hood),
        (0.93, nose * 1.05, lip + 0.12), (1.00, nose, lip),
    ]

    def sculpt(t, a, b, c, d):
        return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))

    sections = []
    for i, (rear, front) in enumerate(zip(profile, profile[1:])):
        a, d = profile[max(0, i - 1)], profile[min(i + 2, len(profile) - 1)]
        for step in range(3):
            f = step / 3
            sections.append((rear[0] + (front[0] - rear[0]) * f,
                             sculpt(f, a[1], rear[1], front[1], d[1]),
                             sculpt(f, a[2], rear[2], front[2], d[2])))
    sections.append(profile[-1])
    body = []
    for nz, span, top in sections:
        z, belt = nz * half_l, span * half_w
        axle_gap = min(abs(z - rear_axle), abs(z - front_axle))
        arch = 0.26
        if axle_gap < 0.405:
            arch = max(arch, wheel_radius + math.sqrt(0.405 ** 2 - axle_gap ** 2))
            top = max(top, arch + 0.055)
        ring = [
            (-belt * 0.75, 0.19), (belt * 0.75, 0.19), (belt * 0.96, arch),
            (belt, max(arch + 0.01, top - 0.12)), (belt * 0.86, top - 0.016), (belt * 0.59, top + 0.012),
            (-belt * 0.59, top + 0.012), (-belt * 0.86, top - 0.016),
            (-belt, max(arch + 0.01, top - 0.12)), (-belt * 0.96, arch),
        ]
        body.append([(x, y, z) for x, y in ring])
    exterior(body, "car_paint", smooth=True)

    shift = style["cabin"]
    cabin_stretch = {"tourer": 1.10, "longtail": 0.86, "track": 0.99, "prototype": 0.72, "wedge": 1.03, "sculpted": 0.92}[family]
    canopy = []
    for z, base, crown, top in (
        (-1.18, 0.97, 0.91, 0.83), (-0.92, 1.00, 0.92, roof * 0.94),
        (-0.62, 0.98, 1.00, roof), (-0.26, 0.98, 1.00, roof * 0.998),
        (0.19, 0.96, 0.94, roof * 0.95), (0.48, 0.91, 0.95, roof * 0.85), (0.80, 0.90, 0.91, hood + 0.045),
    ):
        wb, wt = base * glass_width * half_w, crown * glass_width * half_w * 0.83
        bottom = 0.70 if family == "prototype" else 0.746
        top = max(top, bottom + 0.04)
        z = z * cabin_stretch + shift
        canopy.append([(-wb, bottom, z), (wb, bottom, z), (wt, top - 0.025, z),
                       (wt * 0.68, top, z), (-wt * 0.68, top, z), (-wt, top - 0.025, z)])
    exterior(canopy, "car_window", roof_panels=True)
    for rear, front in zip(body, body[1:]):
        if rear[5][2] < 0.88 or front[5][2] > half_l - 0.12:
            continue
        # Hood recesses follow the loft instead of sitting above the paint.
        for side in (-1, 1):
            inset = 0.056 if family in {"longtail", "tourer"} else 0.106
            x0, y0, z0 = rear[5]
            x1, y1, z1 = front[5]
            f = 0.68 if family in {"prototype", "track"} else 0.42
            points = [(side * (f * x0), y0 + 0.006, z0), (side * (f * x1), y1 + 0.006, z1),
                      (side * (f * x1 + inset), y1 + 0.006, z1), (side * (f * x0 + inset), y0 + 0.006, z0)]
            panel(chassis, points[::side], accent if family == "prototype" else "#23313e", "car_carbon")
    for side in (-1, 1):
        # Rocker, door intake, glazed pillar and mirror.
        panel(chassis, [(side * half_w * x, y, z) for x, y, z in (
            (0.90, 0.32, -0.87), (0.89, 0.39, 0.75), (0.86, 0.51, 0.43), (0.92, 0.56, -0.74),
        )][::side], "#161e28", "car_carbon")
        chassis.box(side * half_w * 0.95, 0.552, -0.13, 0.035, 0.024, 0.17, "#62717a", "metal")
        chassis.box(side * half_w * 0.82, 0.78, 0.41 + shift, 0.28, 0.08, 0.09, "#233844", "car_carbon")
        chassis.box(side * half_w * 0.96, 0.82, 0.40 + shift, 0.16, 0.072, 0.16, paint, "car_paint")
        # Front splitter, brake inlet and trailing diffuser fins.
        chassis.box(side * half_w * 0.75, 0.225, half_l - 0.20, 0.31, 0.10, 0.17, "#17212a", "car_carbon")
        for blade in range(3):
            chassis.box(side * (0.17 + blade * 0.22), 0.183, -half_l + 0.055, 0.033, 0.100, 0.32, "#283139", "car_carbon")
        if family in {"track", "prototype", "wedge"}:
            for row in range(3):
                chassis.box(side * half_w * 0.75, hood + 0.038, front_axle - 0.21 + row * 0.098,
                            0.18, 0.012, 0.045, "#20292d", "car_carbon")
        if family in {"prototype", "track"}:
            for step in range(4):
                chassis.box(side * half_w * 0.63, 0.688 - step * 0.025, -half_l + 0.22 + step * 0.135,
                            0.25, 0.016, 0.06, "#26303a", "car_carbon")
        if family == "wedge":
            panel(chassis, [(side * half_w * x, y, z) for x, y, z in (
                (0.97, 0.33, -0.93), (0.94, 0.45, -0.39), (0.96, 0.65, -0.78), (0.99, 0.67, -1.03),
            )][::side], "#202a36", "car_carbon")

    front_z, rear_z = half_l + 0.006, -half_l - 0.009
    chassis.box(0, 0.228, half_l - 0.095, width * nose * 0.90, 0.036, 0.35, "#171f29", "car_carbon")
    chassis.box(0, 0.28, front_z, width * nose * 0.73, 0.127, 0.04, "#101821", "car_carbon")
    for grille in range(-3, 4):
        chassis.box(grille * width * 0.067, 0.29, front_z + 0.025, 0.018, 0.089, 0.024, "#28343c", "metal")
    chassis.box(0, 0.22, rear_z, width * tail * 0.77, 0.105, 0.09, "#171f29", "car_carbon")
    for side in (-1, 1):
        if style["lights"] == "quad":
            for light in range(3):
                chassis.box(side * (0.43 + light * 0.112) * half_w, lip - 0.058, front_z + 0.027,
                            0.070, 0.045, 0.042, "#dce9fa", "car_head")
        elif style["lights"] == "round":
            for center in (side * half_w * 0.61,):
                angles = [i * math.tau / 16 for i in range(16)]
                lens = [(center + math.sin(a) * 0.094, lip - 0.019 + math.cos(a) * 0.063, front_z + 0.025) for a in angles]
                panel(chassis, lens[::-1], "#ecf3fc", "car_head")
        else:
            panel(chassis, [(side * x * half_w, y, z) for x, y, z in (
                (0.41, lip - 0.055, front_z + 0.027), (0.70, lip - 0.066, front_z + 0.017),
                (0.83, lip + 0.056, front_z - 0.205), (0.47, lip + 0.031, front_z - 0.14),
            )][::side], "#dbf7ff", "car_head")
        if style["lights"] != "strip":
            for row in range(2 if style["lights"] == "split" else 1):
                chassis.box(side * half_w * 0.61, 0.485 - row * 0.052, rear_z, width * 0.20 - row * 0.076,
                            0.033, 0.053, "#f52046", "car_tail")
    if style["lights"] == "strip":
        chassis.box(0, 0.496, rear_z, width * tail * 0.9, 0.034, 0.052, "#ec244b", "car_tail")
    for pipe in style["exhausts"]:
        y = style["exhaustY"]
        for i in range(14):
            a, b = [i * math.tau / 14, (i + 1) * math.tau / 14]
            def rim(angle, radius, z):
                return pipe + math.cos(angle) * radius, y + math.sin(angle) * radius, z
            panel(chassis, [rim(a, 0.065, rear_z - 0.06), rim(a, 0.046, rear_z - 0.06),
                            rim(b, 0.046, rear_z - 0.06), rim(b, 0.065, rear_z - 0.06)], "#8b9ba6", "metal")
            panel(chassis, [rim(a, 0.046, rear_z - 0.06), rim(a, 0.039, rear_z + 0.024),
                            rim(b, 0.039, rear_z + 0.024), rim(b, 0.046, rear_z - 0.06)], "#27303b", "car_carbon")
        panel(chassis, [rim(i * math.tau / 14, 0.040, rear_z + 0.025) for i in reversed(range(14))], "#13181e", "car_carbon")

    if style["wing"]:
        y = 0.68 + style["wing"]
        for side in (-1, 1):
            chassis.box(side * half_w * 0.53, 0.65, -half_l * 0.78, 0.075, y - 0.65, 0.16, "#222c37", "car_carbon")
            chassis.box(side * half_w * 0.97, y - 0.04, -half_l * 0.78, 0.035, 0.18, 0.32, accent, "car_paint")
        chassis.box(0, y, -half_l * 0.78, width * 0.98, 0.054, 0.29, "#26313d", "car_carbon")
        chassis.box(0, y + 0.047, -half_l * 0.84, width * 0.9, 0.012, 0.035, accent, "car_paint")

    parts = [(key, chassis, None, None)]
    for side, side_name in ((-1, "l"), (1, "r")):
        for axle, prefix in ((front_axle, "f"), (rear_axle, "r")):
            slot = key + "_" + prefix + side_name
            wheel = Mesh()
            for i in range(24):
                a, b = (j * math.tau / 24 for j in (i, i + 1))
                def circle(angle, radius, inset):
                    return inset * side, math.cos(angle) * radius, math.sin(angle) * radius
                for outer_r, inner_r, outer_x, inner_x, color, surface in (
                    (0.335, 0.335, 0.085, -0.147, "#21252d", "car_rubber"),
                    (0.335, 0.268, 0.085, 0.119, "#292d35", "car_rubber"),
                    (0.268, 0.210, 0.119, 0.119, "#667786", "metal"),
                    (0.207, 0.045, 0.107, 0.115, "#222832", "car_carbon"),
                ):
                    points = [circle(a, outer_r, outer_x), circle(b, outer_r, outer_x),
                              circle(b, inner_r, inner_x), circle(a, inner_r, inner_x)]
                    panel(wheel, points[::side], color, surface)
                if i % 4 == 0:
                    spoke = [circle(a, 0.231, 0.125), circle(b, 0.225, 0.125),
                             circle(b + 0.19, 0.057, 0.13), circle(a + 0.11, 0.057, 0.13)]
                    panel(wheel, spoke[::side], "#c6d1d6", "metal")
            parts.append((slot + "_turn", Mesh(), key, [side * half_w * 0.9, wheel_radius + 0.013, axle]))
            parts.append((slot + "_spin", wheel, slot + "_turn", None))
    return parts


def write_supercar_fleet():
    parts = [part for style in SUPERCARS for part in supercar_parts(style)]
    Mesh().write("supercar_fleet", parts=parts, copies={"owned_apex": "apex", "owned_touring": "coastline"})


def make_nitro_flame():
    mesh = Mesh()
    for scale, rings in (
        (1, [(0.003, 0.048, "#527df7"), (-0.19, 0.093, "#36a7ff"), (-0.51, 0.066, "#43d9ff"),
             (-0.91, 0.036, "#7069ff"), (-1.3, 0.002, "#ff906c")]),
        (0.56, [(0.006, 0.047, "#fff6d5"), (-0.15, 0.102, "#dcffff"), (-0.47, 0.061, "#7deaff"), (-0.94, 0.002, "#ffd4a3")]),
    ):
        for (z0, r0, color), (z1, r1, _) in zip(rings, rings[1:]):
            for i in range(8):
                a, b = (j * math.tau / 8 for j in (i, i + 1))
                points = [(math.cos(angle) * radius * scale, math.sin(angle) * radius * scale, z)
                          for angle, radius, z in ((b, r0, z0), (a, r0, z0), (a, r1, z1), (b, r1, z1))]
                mesh.face(points, (math.cos((a + b) / 2), math.sin((a + b) / 2), 0), color)
    return mesh


def finish_ferrari_glass():
    path = RUNTIME / "car.glb"
    payload = path.read_bytes()
    length = struct.unpack_from("<I", payload, 12)[0]
    model = json.loads(payload[20:20 + length])
    glass = next(item for item in model["materials"] if item["name"] == "Glass_Gray")
    if glass.get("alphaMode") == "OPAQUE":
        return
    glass["alphaMode"] = "OPAQUE"
    glass["doubleSided"] = True
    surface = glass["pbrMetallicRoughness"]
    surface.update(baseColorFactor=[0.025, 0.052, 0.075, 1], metallicFactor=0.43, roughnessFactor=0.20)
    chunk = json.dumps(model, separators=(",", ":")).encode()
    chunk += b" " * (-len(chunk) % 4)
    tail = payload[20 + length:]
    path.write_bytes(struct.pack("<4sIIII", b"glTF", 2, 20 + len(chunk) + len(tail), len(chunk), 0x4E4F534A) + chunk + tail)


def make_blaster(scatter=False):
    mesh = Mesh()
    frame = "#34424f" if scatter else "#333048"
    glow = "#ffac72" if scatter else "#5ff4d6"
    length = 0.49 if scatter else 0.29
    mesh.box(0, -0.10, -0.045, 0.084, 0.14, 0.097, "#231d33")
    mesh.box(0, 0.02, length * 0.28, 0.112 if scatter else 0.087, 0.11, length, frame, "metal")
    mesh.box(0, 0.054, length * 0.38, 0.128 if scatter else 0.098, 0.031, length * 0.46, glow, "lamp")
    mesh.box(0, 0.04, length * 0.78, 0.13 if scatter else 0.095, 0.06, 0.047, glow, "lamp")
    if scatter:
        mesh.box(0, -0.026, 0.19, 0.124, 0.065, 0.19, "#1e2432")
    else:
        mesh.box(0, 0.126, -0.043, 0.043, 0.025, 0.05, glow, "lamp")
    return mesh


def make_shot_trace():
    mesh = Mesh()
    mesh.box(0, -0.025, 0.5, 0.05, 0.05, 1.0, "#ffdc7e")
    return mesh


def make_service_rifle():
    mesh = Mesh()
    wood, steel, edge = "#895138", "#343844", "#555b67"
    mesh.box(0, -0.075, -0.025, 0.069, 0.137, 0.087, wood)
    mesh.box(0, 0.036, 0.08, 0.082, 0.105, 0.31, steel, "metal")
    mesh.box(0, 0.13, 0.066, 0.065, 0.032, 0.26, edge, "metal")
    mesh.box(0, 0.046, 0.29, 0.091, 0.090, 0.23, wood)
    mesh.box(0, 0.066, -0.255, 0.078, 0.081, 0.24, wood)
    mesh.box(0, 0.044, -0.373, 0.085, 0.116, 0.029, steel, "metal")
    mesh.box(0, 0.077, 0.462, 0.043, 0.044, 0.31, steel, "metal")
    mesh.box(0, 0.116, 0.514, 0.035, 0.062, 0.040, edge, "metal")
    for height, offset in ((0.035, 0.105), (-0.017, 0.094), (-0.069, 0.071), (-0.121, 0.041)):
        mesh.box(0, height, offset, 0.063, 0.05, 0.103, steel, "metal")
    return mesh


def make_shot_flash():
    mesh = Mesh()
    for angle in (0, math.tau / 6, math.tau / 3):
        x, y = math.cos(angle) * 0.14, math.sin(angle) * 0.14
        points = [(x, y, -0.04), (0, 0, 0.28), (-x, -y, -0.04), (0, 0, -0.09)]
        mesh.face(points, (0, 1, 0), "#ffe8ac", "lamp")
        mesh.face(points[::-1], (0, -1, 0), "#ffe8ac", "lamp")
    return mesh


def add_character_actions(name):
    """Add upper-body clips to the bundled character rig."""
    path = RUNTIME / (name + ".glb")
    asset = path.read_bytes()
    json_length = struct.unpack_from("<I", asset, 12)[0]
    scene = json.loads(asset[20:20 + json_length])
    names = {clip["name"] for clip in scene["animations"]}
    expected = {"OpenCity_BoxJab", "OpenCity_BoxCross", "OpenCity_BoxGuard", "OpenCity_Down"}
    expected |= {"OpenCity_Aim", "OpenCity_RifleFire", "OpenCity_Fly"} if name == "hero" else {"OpenCity_Talk", "OpenCity_Punch"}
    if expected <= names:
        return
    data = bytearray(asset[28 + json_length:])
    nodes = scene["nodes"]
    index_by_name = {node.get("name"): index for index, node in enumerate(nodes)}
    parents = {child: index for index, node in enumerate(nodes) for child in node.get("children", [])}
    idle = next(animation for animation in scene["animations"] if animation["name"].endswith("_Idle"))
    rest = {}
    for channel in idle["channels"]:
        sampler = idle["samplers"][channel["sampler"]]
        key = scene["accessors"][sampler["output"]]
        view = scene["bufferViews"][key["bufferView"]]
        offset = view.get("byteOffset", 0) + key.get("byteOffset", 0)
        target = channel["target"]
        width = 4 if target["path"] == "rotation" else 3
        rest[target["node"], target["path"]] = struct.unpack_from("<" + "f" * width, data, offset)

    def add(a, b):
        return tuple(x + y for x, y in zip(a, b))

    def scaled(vector, factor):
        return tuple(factor * value for value in vector)

    def unit(vector):
        return scaled(vector, 1 / max(1e-8, math.hypot(*vector)))

    def cross(a, b):
        return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])

    def dot(a, b):
        return sum(x * y for x, y in zip(a, b))

    def inverse(q):
        return (-q[0], -q[1], -q[2], q[3])

    def multiply(a, b):
        xyz = add(add(scaled(a[:3], b[3]), scaled(b[:3], a[3])), cross(a[:3], b[:3]))
        return (*xyz, a[3] * b[3] - dot(a[:3], b[:3]))

    def rotate(q, v):
        return multiply(multiply(q, (*v, 0)), inverse(q))[:3]

    def rotate_toward(old, direction):
        a, b = rotate(old, (0, 1, 0)), unit(direction)
        return unit(multiply(unit((*cross(a, b), 1 + dot(a, b))), old))

    def world(index):
        if index not in parents:
            parent_position, parent_rotation, parent_scale = (0, 0, 0), (0, 0, 0, 1), 1
        else:
            parent_position, parent_rotation, parent_scale = world(parents[index])
        node = nodes[index]
        rotation = rest.get((index, "rotation"), node.get("rotation", (0, 0, 0, 1)))
        translation = rest.get((index, "translation"), node.get("translation", (0, 0, 0)))
        scale = rest.get((index, "scale"), node.get("scale", (1, 1, 1)))[0]
        return (add(parent_position, rotate(parent_rotation, scaled(translation, parent_scale))),
                multiply(parent_rotation, rotation), parent_scale * scale)

    def arm_pose(side, hand, elbow_hint):
        upper = index_by_name["UpperArm." + side]
        lower = index_by_name["LowerArm." + side]
        palm = index_by_name["Palm." + side]
        origin, upper_rotation, scale = world(upper)
        _, lower_rotation, _ = world(lower)
        _, shoulder_rotation, _ = world(parents[upper])
        reach = add(hand, scaled(origin, -1))
        arm_length = math.hypot(*nodes[lower]["translation"]) * scale
        forearm = math.hypot(*nodes[palm]["translation"]) * scale
        distance = max(abs(arm_length - forearm) + 0.002, min(arm_length + forearm - 0.002, math.hypot(*reach)))
        direction = unit(reach)
        along = (arm_length ** 2 - forearm ** 2 + distance ** 2) / (2 * distance)
        outward = unit(add(elbow_hint, scaled(direction, -dot(elbow_hint, direction))))
        elbow = add(scaled(direction, along), scaled(outward, math.sqrt(max(0, arm_length ** 2 - along ** 2))))
        upper_target = rotate_toward(upper_rotation, elbow)
        lower_target = rotate_toward(lower_rotation, add(scaled(direction, distance), scaled(elbow, -1)))
        return {upper: multiply(inverse(shoulder_rotation), upper_target), lower: multiply(inverse(upper_target), lower_target)}

    def accessor(values, width, time=False):
        flat = list(values) if width == 1 else [value for vector in values for value in vector]
        scene["bufferViews"].append({"buffer": 0, "byteOffset": len(data), "byteLength": len(flat) * 4})
        data.extend(struct.pack("<" + "f" * len(flat), *flat))
        item = {"bufferView": len(scene["bufferViews"]) - 1, "componentType": 5126,
                "count": len(values), "type": "SCALAR" if width == 1 else "VEC4"}
        if time:
            item.update(min=[values[0]], max=[values[-1]])
        scene["accessors"].append(item)
        return len(scene["accessors"]) - 1

    def clip(label, times, frames):
        if "OpenCity_" + label in names:
            return
        time = accessor(times, 1, time=True)
        channels, samplers = [], []
        for joint in frames[0]:
            channels.append({"sampler": len(samplers), "target": {"node": joint, "path": "rotation"}})
            values = []
            for frame in frames:
                key = unit(frame[joint])
                values.append(scaled(key, -1) if values and dot(values[-1], key) < 0 else key)
            samplers.append({"input": time, "output": accessor(values, 4), "interpolation": "LINEAR"})
        scene["animations"].append({"name": "OpenCity_" + label, "channels": channels, "samplers": samplers})

    rest_rotations = {index: rotation for (index, channel), rotation in rest.items() if channel == "rotation"}
    torso = index_by_name["Torso"]
    shoulder_y = world(index_by_name["UpperArm.R"])[0][1]

    def bend(joint, angle, axis=(1, 0, 0)):
        index = index_by_name[joint]
        base = rest_rotations.get(index, nodes[index].get("rotation", (0, 0, 0, 1)))
        return {index: multiply(base, (*scaled(axis, math.sin(angle / 2)), math.cos(angle / 2)))}

    def boxing(side, extension, twist):
        left = extension if side == "L" else 0
        right = extension if side == "R" else 0
        return {**rest_rotations,
                **arm_pose("L", (0.19 - left * 0.17, shoulder_y + 0.025, 0.22 + left * 0.46), (0.8, -1, 0)),
                **arm_pose("R", (-0.20 + right * 0.17, shoulder_y - 0.03, 0.18 + right * 0.48), (-0.8, -1, 0)),
                torso: multiply(rest_rotations[torso], (0, math.sin(twist / 2), 0, math.cos(twist / 2)))}

    guard = boxing("L", 0, -0.12)
    clip("BoxGuard", [0, 0.36, 0.72], [guard, boxing("L", 0.05, -0.03), guard])
    for side, label, twist in (("L", "BoxJab", 0.28), ("R", "BoxCross", -0.48)):
        clip(label, [0, 0.12, 0.31, 0.40, 0.64], [guard, boxing(side, -0.20, -twist * 0.54),
            boxing(side, 1, twist), boxing(side, 0.58, twist * 0.64), guard])
    down = {**rest_rotations,
            **arm_pose("L", (0.48, shoulder_y - 0.29, 0.10), (0.8, -0.4, 0)),
            **arm_pose("R", (-0.34, shoulder_y - 0.43, 0.13), (-0.8, 0, 0.5)),
            **bend("UpperLeg.L", -0.28), **bend("LowerLeg.L", 0.50),
            **bend("UpperLeg.R", 0.12), **bend("LowerLeg.R", 0.21), **bend("Head", 0.22, (0, 0, 1))}
    clip("Down", [0, 0.25, 0.55], [guard, down, down])

    if name == "hero":
        def flight(sway):
            return {**rest_rotations,
                    **arm_pose("L", (0.16 + sway, shoulder_y + 0.55, 0.10), (0.6, 0, 0.7)),
                    **arm_pose("R", (-0.23, shoulder_y + 0.11 + sway, 0.28), (-0.8, 0, 0.4)),
                    **bend("UpperLeg.L", -0.09 - sway), **bend("LowerLeg.R", 0.24 + sway), **bend("Head", -0.20)}
        clip("Fly", [0, 0.48, 0.96], [flight(0), flight(0.026), flight(0)])
        def aim(kick):
            return {**arm_pose("R", (-0.19, 1.27 + kick * 0.18, 0.31 - kick), (-0.68, -1, -0.15)),
                    **arm_pose("L", (-0.15, 1.30 + kick * 0.77, 0.54 - kick), (0.62, -1, -0.15))}
        ready = aim(0)
        clip("Aim", [0, 0.6], [ready, ready])
        clip("RifleFire", [0, 0.025, 0.073, 0.115], [ready, aim(0.07), aim(0.025), ready])
    else:
        head = index_by_name["Head"]
        head_rest = rest.get((head, "rotation"), nodes[head]["rotation"])
        shoulder_y = world(index_by_name["UpperArm.R"])[0][1]
        frames = []
        for reach, nod in ((0.02, 0), (0.23, 0.12), (0.36, -0.05), (0.27, 0.10), (0.02, 0)):
            frame = arm_pose("R", (-0.35 - reach * 0.13, shoulder_y - 0.48 + reach * 0.74, 0.03 + reach),
                             (-0.72, -1, 0.22))
            frame[head] = multiply(head_rest, (math.sin(nod / 2), 0, 0, math.cos(nod / 2)))
            frames.append(frame)
        clip("Talk", [0, 0.48, 0.97, 1.55, 2.35], frames)
        swings = []
        for reach, elevation in ((0.21, 0.03), (0.04, 0.07), (0.66, 0.03), (0.31, -0.04), (0.22, 0.02)):
            swings.append(arm_pose("R", (-0.24 + reach * 0.13, shoulder_y - 0.21 + elevation, reach),
                                   (-0.71, -0.84, -0.15)))
        clip("Punch", [0, 0.15, 0.31, 0.49, 0.64], swings)

    scene["buffers"][0]["byteLength"] = len(data)
    description = json.dumps(scene, separators=(",", ":")).encode()
    description += b" " * (-len(description) % 4)
    path.write_bytes(struct.pack("<4sIIII", b"glTF", 2, 28 + len(description) + len(data), len(description), 0x4E4F534A)
                     + description + struct.pack("<II", len(data), 0x004E4942) + data)


def make_scooter():
    mesh = Mesh()
    mesh.box(0, 0.31, -0.16, 0.54, 0.28, 1.23, "#c77b58", "sports_paint")
    mesh.box(0, 0.61, -0.58, 0.38, 0.11, 0.49, "#252a31")
    mesh.box(0, 0.43, 0.53, 0.14, 0.58, 0.15, "#778b94", "metal")
    mesh.box(0, 0.98, 0.51, 0.66, 0.056, 0.10, "#313946")
    for z in (-0.74, 0.73):
        mesh.tube((0, 0.05, z), (0, 0.47, z), 0.21, 0.21, "#29313c")
        mesh.box(0, 0.07, z, .19, .34, .42, "#292929")
    mesh.box(0.24, 0.27, -0.84, 0.11, 0.09, 0.35, "#343c47", "metal")
    return mesh


def make_pickup():
    mesh = Mesh()
    mesh.box(0, 0.38, 0, 1.96, 0.55, 4.72, "#3f826f", "sports_paint")
    mesh.box(0, 0.93, 0.37, 1.73, 0.62, 1.65, "#314958", "glass")
    mesh.box(0, 1.55, 0.37, 1.79, 0.09, 1.7, "#569180", "sports_paint")
    for x in (-0.89, 0.89):
        mesh.box(x, 0.91, -1.45, 0.19, 0.34, 1.57, "#427d6c")
        for z in (-1.5, 1.5):
            mesh.box(x, .04, z, .31, .72, .72, "#272733")
            mesh.box(x * 1.19, .25, z, .038, .29, .31, "#99adb4", "metal")
        mesh.box(x * .72, .61, 2.37, .39, .11, .04, "#fff5cd", "lamp")
    mesh.box(0.66, 0.28, -2.35, 0.12, 0.10, 0.14, "#56636a", "metal")
    return mesh


def make_speedboat():
    mesh = Mesh()
    hull = [(-1.2, 0.38, -2.3), (1.2, 0.38, -2.3), (1.04, 0.38, 1.3), (0, 0.53, 2.57), (-1.04, 0.38, 1.3)]
    keel = [(x * .70, -0.3, z * .86) for x, y, z in hull]
    mesh.face(tuple(reversed(hull)), (0, 1, 0), "#e9e4d9", "sports_paint")
    for i in range(len(hull)):
        j = (i + 1) % len(hull)
        normal = (0, 0, -1) if i == 0 else (1 if i < 3 else -1, 0, 0)
        mesh.face([hull[i], hull[j], keel[j], keel[i]], normal, "#358a98", "sports_paint")
    mesh.box(0, .40, .26, 1.26, .36, .16, "#4a697a", "glass")
    mesh.box(0, .37, -.54, 1.56, .33, .57, "#6a4d44")
    return mesh


def make_helicopter():
    mesh = Mesh()
    black, trim, glass = "#171b21", "#252a32", "#344550"
    gold = "#cfad4e"
    sides = 32

    def closed_shell(rings, paint):
        def point(section, i):
            z, width, height, mid_y = rings[section]
            theta = math.tau * (i % sides) / sides
            return (width * math.sin(theta), mid_y + height * math.cos(theta), z)

        def normal(section, i):
            _, width, height, _ = rings[section]
            previous = rings[max(0, section - 1)]
            following = rings[min(len(rings) - 1, section + 1)]
            dz, dw, dh, dy = (b - a for a, b in zip(previous, following))
            theta = math.tau * (i % sides) / sides
            sin, cos = math.sin(theta), math.cos(theta)
            vector = (dz * height * sin, dz * width * cos,
                      -dw * height * sin * sin - width * cos * (dy + dh * cos))
            length = math.hypot(*vector)
            return tuple(value / length for value in vector)

        for section in range(len(rings) - 1):
            for i in range(sides):
                corners = ((section, i), (section + 1, i), (section + 1, i + 1), (section, i + 1))
                normals = [normal(row, side) for row, side in corners]
                color, material = paint(section, i)
                mesh.face([point(row, side) for row, side in corners], normals[0], color, material,
                          vertex_normals=normals)
        mesh.face([point(0, i) for i in range(sides)], (0, 0, -1), black, "sports_paint")
        last = len(rings) - 1
        mesh.face([point(last, i) for i in reversed(range(sides))], (0, 0, 1), black, "sports_paint")

    def cabin_paint(section, sector):
        if section >= 1 and sector in (8, 23):
            return gold, "sports_paint"
        if section in (5, 7) and sector in (3, 4, 5, 6, 25, 26, 27, 28):
            return glass, "car_window"
        if section in (8, 9) and sector in (*range(1, 6), *range(26, 31)):
            return glass, "car_window"
        return (black if sector not in range(11, 21) else "#111318"), "sports_paint"

    # The tail, cabin and rounded nose share a continuous, capped fuselage.
    closed_shell([(-3.64, .075, .080, 1.00), (-3.38, .145, .140, 1.01),
                  (-2.36, .215, .173, .94), (-1.58, .39, .29, .79),
                  (-1.11, .68, .54, .76), (-.77, .84, .63, .76),
                  (-.25, .88, .64, .76), (-.17, .88, .64, .76), (.47, .86, .62, .76),
                  (.78, .80, .58, .73), (1.14, .68, .45, .64),
                  (1.46, .46, .29, .54), (1.64, .23, .15, .48)], cabin_paint)
    closed_shell([(-1.25, .24, .09, 1.29), (-.92, .43, .19, 1.33),
                  (-.36, .49, .22, 1.35), (.16, .47, .20, 1.36),
                  (.58, .28, .12, 1.36)], lambda row, side: (trim, "sports_paint"))
    mesh.tube((0, 1.46, .11), (0, 1.75, .11), .095, .067, "#747a82", "metal", sides=14)

    # Vertical stabilizer with sealed end faces and a swept tip.
    fin = [(-3.64, .99), (-2.78, 1.02), (-3.24, 1.89), (-3.48, 1.89)]
    for side in (-1, 1):
        panel = [(side * .072, y, z) for z, y in fin]
        mesh.face(panel if side == -1 else panel[::-1], (side, 0, 0), black, "sports_paint")
    for i, (z, y) in enumerate(fin):
        nz, ny = fin[(i + 1) % len(fin)]
        edge = [(-.072, y, z), (.072, y, z), (.072, ny, nz), (-.072, ny, nz)]
        length = math.hypot(ny - y, nz - z)
        mesh.face(edge, (0, -(nz - z) / length, (ny - y) / length), gold if i == 3 else trim,
                  "sports_paint")
    mesh.box(0, .99, -2.99, 1.47, .075, .43, trim, "sports_paint")
    mesh.box(.115, 1.43, -3.41, .10, .18, .18, "#65717b", "metal")
    mesh.box(.19, 1.16, -3.45, .045, .73, .075, black, "metal")
    mesh.box(.19, 1.49, -3.78, .045, .075, .73, black, "metal")
    mesh.box(0, .46, 1.61, .20, .075, .045, "#dfe9e9", "car_head")

    def wheel(x, z, radius, width):
        angles = [math.tau * i / 16 for i in range(16)]
        y = radius + .018
        profiles = [(-.5, .81), (-.39, 1), (.39, 1), (.5, .81)]
        rings = [[(x + offset * width, y + radius * scale * math.cos(a), z + radius * scale * math.sin(a))
                  for a in angles] for offset, scale in profiles]
        for left, right in zip(rings, rings[1:]):
            for i, a in enumerate(angles):
                j = (i + 1) % len(angles)
                angle = a + math.pi / len(angles)
                mesh.face([left[i], left[j], right[j], right[i]], (0, math.cos(angle), math.sin(angle)),
                          "#191b1e", "car_rubber")
        mesh.face(rings[0][::-1], (-1, 0, 0), "#303741", "metal")
        mesh.face(rings[-1], (1, 0, 0), "#303741", "metal")

    for side in (-1, 1):
        mesh.box(side * .87, .69, -.51, .035, .032, .195, "#6b7077", "metal")
        mesh.box(side * .70, .15, -.69, .095, .53, .12, "#525962", "metal")
        wheel(side * .70, -.70, .17, .20)
        mesh.box(side * 1.03, .39, -.56, .34, .085, .85, trim, "metal")
    mesh.box(0, .14, 1.03, .12, .37, .11, "#626973", "metal")
    wheel(0, 1.06, .13, .16)
    return mesh


def make_rotor():
    mesh = Mesh()
    mesh.box(0, 0, 0, 6.1, .045, .15, "#303541")
    mesh.box(0, 0, 0, .15, .045, 6.1, "#303541")
    for offset in (-2.88, 2.88):
        mesh.box(offset, .046, 0, .19, .006, .15, "#f6d282")
        mesh.box(0, .046, offset, .15, .006, .19, "#f6d282")
    return mesh


def make_mission_ring():
    mesh = Mesh()
    for i in range(36):
        a, b = (math.tau * n / 36 for n in (i, i + 1))
        mesh.face([(math.sin(angle) * r, .022, math.cos(angle) * r)
                   for angle, r in ((a, 2.0), (b, 2.0), (b, 1.80), (a, 1.80))],
                  (0, 1, 0), "#9af2d2")
    return mesh


def make_ripple():
    mesh = Mesh()
    for i in range(28):
        a = math.tau * i / 28
        b = math.tau * (i + 1) / 28
        mesh.face([(math.sin(angle) * radius, 0, math.cos(angle) * radius)
                   for angle, radius in ((a, 1.0), (b, 1.0), (b, 0.92), (a, 0.92))],
                  (0, 1, 0), "#a3e1e9")
    return mesh


def make_city_expansion():
    mesh = Mesh()
    west, north, south = (CITY["bounds"][key] for key in ("west", "north", "south"))
    extension = EXPANSION["westLimit"]
    mesh.box((west + extension) / 2, -.30, (north + south) / 2, west - extension, .304, south - north, "#76866b", "grass")
    for name in ("bridge", "island"):
        bounds = EXPANSION[name]
        left, right, top, bottom = (bounds[key] for key in ("west", "east", "north", "south"))
        mesh.box((left + right) / 2, -.57, (top + bottom) / 2, right - left, .75, bottom - top,
                 "#a09e91" if name == "bridge" else "#a7af7b", "tile" if name == "bridge" else "grass")

    for route in EXPANSION["roads"]:
        points = route["points"]
        half = route["width"] / 2
        y = .018 if route["id"] == "cedar-loop" else .195

        def edge(index, offset, height):
            point = points[index]
            before = points[max(0, index - 1)]
            after = points[min(len(points) - 1, index + 1)]
            dx, dz = after["x"] - before["x"], after["z"] - before["z"]
            scale = offset / math.hypot(dx, dz)
            return point["x"] + dz * scale, height, point["z"] - dx * scale

        for index in range(len(points) - 1):
            for left, right, offset, color in ((-half, half, 0, "#4e5156"),
                    (-half + .24, -half + .09, .005, "#eee7d3"), (half - .09, half - .24, .005, "#eee7d3")):
                near, far = sorted((left, right))
                mesh.face([edge(index, near, y + offset), edge(index + 1, near, y + offset),
                           edge(index + 1, far, y + offset), edge(index, far, y + offset)], (0, 1, 0), color, "road")
            start, end = points[index], points[index + 1]
            length = math.hypot(end["x"] - start["x"], end["z"] - start["z"])
            for offset in range(4, int(length) - 2, 6):
                a, b = edge(index, -.10, y + .007), edge(index + 1, -.10, y + .007)
                c, d = edge(index, .10, y + .007), edge(index + 1, .10, y + .007)

                def along(first, last, distance):
                    return tuple(p + (q - p) * distance / length for p, q in zip(first, last))

                mesh.face([along(a, b, offset), along(a, b, offset + 2.8),
                           along(c, d, offset + 2.8), along(c, d, offset)], (0, 1, 0), "#e9bf69")

    rng = random.Random(618)
    for z in range(north + 15, south - 15, 30):
        broadleaf(mesh, rng.uniform(-500, -469), .005, z, rng.uniform(.85, 1.3), rng.uniform(0, math.tau))
    for x in range(224, 308, 13):
        for z in (91, 130):
            palm(mesh, x, .18, z, rng.uniform(.86, 1.15), rng.uniform(0, math.tau))
    for x in range(94, 183, 15):
        for z in (104.6, 115.4):
            mesh.box(x, .18, z, .15, .58, .15, "#768694", "metal")
            mesh.box(x + 2, .64, z, 14.8, .12, .12, "#a1b1b6", "metal")
    return mesh


def make_flight_cape():
    mesh = Mesh()
    # Coordinates relative to the same model origin as the animated player.
    rows = ((1.52, -.105, .27), (1.32, -.205, .28), (1.02, -.32, .32),
            (.68, -.405, .37), (.39, -.46, .40))
    points = []
    for index, (y, z, width) in enumerate(rows):
        points.append([(fraction * width, y + .095 * fraction * fraction * (index / 4) ** 2,
                        z + .035 * math.cos(column * 2.3 + index * .46) + .045 * abs(fraction))
                       for column, fraction in enumerate((-.98, -.66, -.33, 0, .33, .66, .98))])
    colors = ("#bc2633", "#a11929", "#cf3343", "#a81f30", "#d83b48", "#b72736")
    for row in range(len(points) - 1):
        for column, color in enumerate(colors):
            face = [points[row][column], points[row][column + 1],
                    points[row + 1][column + 1], points[row + 1][column]]
            mesh.face(face, (0, 0, -1), color)
            mesh.face(face[::-1], (0, 0, 1), color, light=.86)
    return mesh


def make_cover(mesh):
    image = Image.new("RGB", (1200, 530))
    draw = ImageDraw.Draw(image)
    for y in range(530):
        t = y / 530
        draw.line((0, y, 1200, y), fill=(int(77 - 38 * t), int(131 - 63 * t), int(157 - 61 * t)))
    draw.ellipse((1002, 33, 1120, 151), fill="#fce09e")

    def project(p):
        x, y, z = p
        return 738 + 1.52 * (x - 0.8 * z), 339 + 0.63 * (x + z) - 3.0 * y

    def depth(face):
        points = face[0]
        return sum(x + z + 0.48 * y for x, y, z in points) / len(points)

    flat = [face for face in mesh.faces if max(p[1] for p in face[0]) < 0.27]
    raised = [face for face in mesh.faces if max(p[1] for p in face[0]) >= 0.27]
    flat.sort(key=lambda face: max(p[1] for p in face[0]))
    for points, normal, color, _, light, _, _ in flat + sorted(raised, key=depth):
        nx, ny, nz = normal
        if nx + nz + ny * 0.6 > 0:
            draw.polygon([project(p) for p in points], fill=tuple(round(value * light) for value in color))
    image.save(OUT / "open_city_cover.jpg", quality=92, optimize=True)


def make_audio(name, seconds, sample, peak=None):
    sample_rate = 24000
    data = [int(32600 * max(-1, min(1, sample(i / sample_rate)))) for i in range(int(sample_rate * seconds))]
    if peak is not None:
        scale = peak * 32600 / max(1, max(map(abs, data)))
        data = [round(value * scale) for value in data]
    with wave.open(str(RUNTIME / f"{name}.wav"), "wb") as file:
        file.setparams((1, 2, sample_rate, 0, "NONE", "not compressed"))
        file.writeframes(struct.pack("<" + "h" * len(data), *data))


def engine_wave(t):
    phase = math.tau * 43 * t
    uneven = 0.79 + 0.21 * math.sin(math.tau * 6 * t)
    return uneven * (0.29 * math.sin(phase) + 0.2 * math.sin(phase * 2.0 + 0.3)
                     + 0.09 * math.sin(phase * 4 + 1) + 0.054 * math.sin(phase * 7))


def checkpoint_wave(t):
    elapsed = t % 0.12
    frequency = 660 if t < 0.12 else 880
    return 0.25 * min(1, elapsed * 130, max(0, (0.12 - elapsed) * 21)) * math.sin(math.tau * frequency * t)


def make_footsteps():
    for index, weight in enumerate((0.84, 0.93, 0.90, 1.0), 1):
        grit = random.Random(184 + index)
        low = 0
        mid = 0

        def pavement(t):
            nonlocal low, mid
            grain = grit.uniform(-1, 1)
            low += 0.065 * (grain - low)
            mid += 0.32 * (grain - mid)
            heel = (1.1 * low + 0.35 * mid + 0.14 * math.sin(math.tau * (94 - index * 3) * t))
            contact = min(1, t * 450) * math.exp(-68 * t)
            toe_time = max(0, t - 0.029 - index * 0.004)
            scuff = min(1, toe_time * 185) * math.exp(-49 * toe_time)
            return heel * contact + (0.30 * mid + 0.14 * grain) * scuff

        make_audio(f"footstep_{index}", 0.14, pavement, peak=0.49 * weight)
    for index, pitch in enumerate((142, 159), 1):
        grit = random.Random(194 + index)
        body = 0

        def tile(t):
            nonlocal body
            grain = grit.uniform(-1, 1)
            body += 0.18 * (grain - body)
            heel = (0.22 * math.sin(math.tau * pitch * t) + 0.63 * body + 0.24 * grain) * math.exp(-83 * t)
            echo = max(0, t - 0.025)
            reflection = 0.085 * body * min(1, echo * 250) * math.exp(-34 * echo)
            return min(1, t * 450) * heel + reflection

        make_audio(f"tile_step_{index}", 0.14, tile, peak=0.40 + 0.02 * index)


def make_soft_footsteps():
    for surface, pitch, peak in (("sand", 72, .31), ("grass", 89, .36)):
        for index in (1, 2):
            rng = random.Random(pitch + index)
            envelope_noise = 0
            filtered = 0

            def step(t):
                nonlocal envelope_noise, filtered
                noise = rng.uniform(-1, 1)
                filtered += (.18 if surface == "sand" else .42) * (noise - filtered)
                envelope_noise += .007 * (abs(noise) - envelope_noise)
                heel = .17 * math.sin(math.tau * (pitch + index * 4) * t) * math.exp(-45 * t)
                scuff = max(0, t - .017 - index * .003)
                grain = (filtered + (.06 if surface == "grass" else .025) * noise)
                return min(1, t * 280) * heel + grain * envelope_noise * min(1, scuff * 105) * math.exp(-24 * scuff)

            make_audio(f"{surface}_step_{index}", .19, step, peak=peak)


def make_sounds():
    noise = random.Random(880)
    boost_rng = random.Random(412)
    make_audio("engine_loop", 1.0, engine_wave)
    make_audio("rotor_loop", 1.0, lambda t: (0.38 * math.sin(math.tau * 48 * t) + 0.13 * math.sin(math.tau * 114 * t))
               * (0.35 + 0.65 * max(0, math.cos(math.tau * 12 * t)) ** 3)
               + 0.04 * math.sin(math.tau * 287 * t))
    make_audio("nitro_rush", 1.0, lambda t: (0.20 * boost_rng.uniform(-1, 1) + 0.12 * math.sin(math.tau * 112 * t))
               * (0.53 + 0.17 * math.cos(math.tau * 19 * t) + 0.12 * math.sin(math.tau * 7 * t)))
    make_audio("checkpoint_tone", 0.24, checkpoint_wave)
    make_audio("street_ambience", 4.0, lambda t: 0.03 * math.sin(math.tau * 47 * t)
               + noise.uniform(-0.035, 0.035) * (0.7 + 0.3 * math.cos(math.tau * 0.25 * t)))
    make_audio("door_latch", 0.24, lambda t: (noise.uniform(-0.60, 0.60) + 0.36 * math.sin(math.tau * 114 * t))
               * min(1, t * 230) * math.exp(-28 * t))
    make_footsteps()
    make_soft_footsteps()
    make_audio("horn", 0.42, lambda t: (0.32 * math.sin(math.tau * 420 * t) + 0.22 * math.sin(math.tau * 501 * t))
               * min(1, t * 60, (0.42 - t) * 25))
    make_audio("punch", 0.18, lambda t: (0.42 * math.sin(math.tau * 93 * t) + noise.uniform(-0.25, 0.25))
               * min(1, t * 500) * math.exp(-29 * t))
    make_audio("swing", 0.16, lambda t: noise.uniform(-0.19, 0.19) * math.sin(math.pi * t / 0.16) * math.exp(-8 * t))
    make_audio("gunshot", 0.27, lambda t: (0.59 * noise.uniform(-1, 1) * math.exp(-36 * t)
                                           + 0.37 * math.sin(math.tau * 118 * t) * math.exp(-54 * t))
               * min(1, t * 2000))
    make_audio("splash", 0.36, lambda t: (0.15 * math.sin(math.tau * (200 * t + 750 * t * t))
                                            + noise.uniform(-0.27, 0.27)) * min(1, t * 95) * math.exp(-11 * t))


if __name__ == "__main__":
    RUNTIME.mkdir(parents=True, exist_ok=True)
    SCENE_MODELS.mkdir(parents=True, exist_ok=True)
    city = make_city()
    city.write("city_block", chunk_size=112)
    make_checkpoint().write("checkpoint", unlit=True)
    write_supercar_fleet()
    finish_ferrari_glass()
    make_nitro_flame().write("nitro_flame", unlit=True)
    make_service_rifle().write("service_rifle")
    make_shot_trace().write("shot_trace", unlit=True)
    make_shot_flash().write("shot_flash", unlit=True)
    make_mission_ring().write("mission_ring", unlit=True)
    make_scooter().write("dispatch_scooter")
    make_pickup().write("dispatch_pickup")
    make_speedboat().write("dispatch_boat")
    make_helicopter().write("dispatch_helicopter")
    make_rotor().write("helicopter_rotor")
    make_ripple().write("ripple", unlit=True)
    make_city_expansion().write("city_expansion", chunk_size=105, output=SCENE_MODELS)
    make_flight_cape().write("flight_cape", unlit=True, output=SCENE_MODELS)
    for character in ("hero", "courier", "runner"):
        add_character_actions(character)
    make_cover(city)
    make_sounds()
    shutil.copyfile(OUT / "CREDITS.md", RUNTIME / "CREDITS.md")
