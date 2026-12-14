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
CITY = json.loads((ROOT / "src/Games/OpenCity/waterfront.json").read_text(encoding="utf-8"))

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
    "metal": (0.48, 0.36),
    "lamp": (0, 0.42),
    "sign": (0, 0.66),
}
SIGNS = ("MARINA", "HARBOR CLUB", "MARKET", "OCEAN CAFE", "GALLERY", "PIER 04")


def rgb(color):
    return tuple(bytes.fromhex(color.lstrip("#")))


def linear(value):
    value /= 255
    return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4


class Mesh:
    def __init__(self):
        self.faces = []

    def face(self, points, normal, color, material="paint", light=1, uv=None):
        if uv is None:
            if abs(normal[1]) > 0.5:
                uv = [(x / 8, z / 8) for x, _, z in points]
            elif abs(normal[0]) > 0.5:
                uv = [(z / 8, -y / 8) for _, y, z in points]
            else:
                uv = [(x / 8, -y / 8) for x, y, _ in points]
        self.faces.append((points, normal, rgb(color), material, light, uv))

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

    def sign(self, x, y, z, width, label):
        height = width * 0.18
        row = SIGNS.index(label)
        top, bottom = (row + 0.08) / 8, (row + 0.92) / 8
        self.face(
            [(x - width / 2, y, z), (x + width / 2, y, z),
             (x + width / 2, y + height, z), (x - width / 2, y + height, z)],
            (0, 0, 1), "#ffffff", "sign", 1,
            [(0, bottom), (1, bottom), (1, top), (0, top)],
        )

    def write(self, name, unlit=False, chunk_size=None):
        binary = bytearray()
        views, accessors, materials, images, textures = [], [], [], [], []
        meshes = defaultdict(list)
        batches = defaultdict(list)
        for face in self.faces:
            points, _, _, surface, _, _ = face
            chunk = None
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
            for points, normal, color, _, light, uv in faces:
                start = len(positions)
                positions.extend(points)
                normals.extend([normal] * len(points))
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
                if unlit:
                    material["extensions"] = {"KHR_materials_unlit": {}}
                material_indices[surface] = len(materials)
                materials.append(material)

            attrs = {
                "POSITION": attribute(positions, 3, True),
                "NORMAL": attribute(normals, 3),
                "COLOR_0": attribute(colors, 3),
                "TEXCOORD_0": attribute(uvs, 2),
            }
            wide = len(positions) > 65535
            packed = struct.pack("<" + ("I" if wide else "H") * len(indices), *indices)
            accessors.append({"bufferView": buffer_view(packed, 34963), "componentType": 5125 if wide else 5123,
                              "count": len(indices), "type": "SCALAR"})
            meshes[chunk].append({"attributes": attrs, "indices": len(accessors) - 1, "material": material_indices[surface]})

        nodes = [{"mesh": index} for index in range(len(meshes))]
        gltf = {
            "asset": {"version": "2.0", "generator": "WallFlash Open City"},
            "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes,
            "meshes": [{"primitives": primitives} for primitives in meshes.values()], "materials": materials,
            "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(binary)}],
        }
        if textures:
            gltf.update(images=images, textures=textures, samplers=[{"magFilter": 9729, "minFilter": 9987}])
        if unlit:
            gltf["extensionsUsed"] = ["KHR_materials_unlit"]
        document = json.dumps(gltf, separators=(",", ":")).encode()
        document += b" " * (-len(document) % 4)
        (RUNTIME / f"{name}.glb").write_bytes(
            struct.pack("<4sII", b"glTF", 2, 28 + len(document) + len(binary))
            + struct.pack("<I4s", len(document), b"JSON") + document
            + struct.pack("<I4s", len(binary), b"BIN\0") + binary
        )


def texture_for(surface):
    if surface == "sign":
        image = Image.new("RGB", (512, 768), "#202632")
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
        point = (x + 0.85 * size * progress ** 2, y + 5.8 * size * progress, z - 0.35 * size * progress ** 2)
        mesh.tube(last, point, size * (0.22 - 0.10 * (segment - 1) / 6), size * (0.22 - 0.10 * progress),
                  "#b18b61" if segment % 2 else "#a77a52")
        last = point
    for frond in range(9):
        angle = phase + frond * math.tau / 9
        dx, dz = math.sin(angle), math.cos(angle)
        length = size * (2.1 + (frond % 3) * 0.32)
        for part in range(6):
            t0, t1 = part / 6, (part + 1) / 6
            points = []
            for t, side in ((t0, -1), (t0, 1), (t1, 1), (t1, -1)):
                width = math.sin(math.pi * t) * length * 0.19 * side
                y = last[1] + size * (1.12 * math.sin(math.pi * t) - 0.62 * t)
                points.append((last[0] + dx * length * t + dz * width, y, last[2] + dz * length * t - dx * width))
            mesh.face(points, (0, 1, 0), ("#3b8156", "#4a9562", "#568d4c")[frond % 3])
            mesh.face(list(reversed(points)), (0, -1, 0), "#37654a", light=0.86)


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
        mesh.sign(x, 2.80, z + d / 2 + 0.11, min(5.2, w * 0.6), SIGNS[index % len(SIGNS)])


def make_city():
    mesh = Mesh()
    box = mesh.box
    rng = random.Random(332)
    west, east, north, south = (CITY["bounds"][key] for key in ("west", "east", "north", "south"))
    middle = (west + east) / 2
    box(middle, -0.52, 0, east - west, 0.49, south - north, "#8c8977", "tile")
    box(222, -0.62, 0, 276, 0.23, south - north + 135, "#3986a0", "water")
    box(middle, -0.29, south + 33, east - west + 50, 0.21, 66, "#606b69", "grass")
    box(west - 22, -0.26, 0, 44, 0.20, south - north, "#657665", "grass")
    box(middle, -0.29, north - 28, east - west + 50, 0.21, 56, "#606b69", "grass")
    half = CITY["roadWidth"] / 2
    for z in CITY["streetsZ"]:
        box((west + 75) / 2, -0.025, z, 75 - west, 0.031, half * 2, "#4e5156", "road")
        for x in range(west + 4, 74, 4):
            if all(abs(x - crossing) > 10 for crossing in CITY["streetsX"]):
                for strip in (-0.11, 0.11):
                    mesh.road_mark(x, z + strip, 2.4, 0.092, "#e9ba65")
    for x in CITY["streetsX"]:
        box(x, -0.025, 0, half * 2, 0.030, south - north, "#4e5156", "road")
        for z in range(north + 3, south - 2, 4):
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
                palm(mesh, x, 0.18, bottom - 4.5, rng.uniform(0.75, 1.12), rng.uniform(0, math.tau))
    for index, data in enumerate(CITY["buildings"]):
        building(mesh, data, index)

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

    box(77.5, -0.05, 0, 13, 0.23, south - north, "#bda686", "tile")
    wall_start = north
    for access in (*CITY["water"]["accessZ"], south + 3):
        wall_end = access - 3
        box(83.9, -0.25, (wall_start + wall_end) / 2, 0.35, 0.65, wall_end - wall_start, "#ddcbb9")
        wall_start = access + 3
    for z in range(north + 6, south - 5, 6):
        if any(abs(z + 3 - access) < 6 for access in CITY["water"]["accessZ"]):
            continue
        box(83.75, 0.4, z, 0.15, 1.16, 0.15, "#55686e", "metal")
        if z < south - 6:
            box(83.75, 1.50, z + 3, 0.08, 0.08, 6.03, "#8c9da0", "metal")
            box(83.75, 1.06, z + 3, 0.055, 0.06, 6.03, "#819297", "metal")
        if z % 12 == 0:
            palm(mesh, 76.7, 0.18, z, rng.uniform(0.8, 1.15), rng.uniform(0, math.tau))
    for z in CITY["water"]["accessZ"]:
        for step in range(5):
            box(82.5 + step * 0.8, -0.47, z, 0.82, 0.64 - step * 0.12, 4.8, "#b9b4a2", "tile")
    for x, z in ((99, 23), (103, -28), (113, 52)):
        box(x, -0.17, z, 3.4, 0.72, 9.5, "#e2d8c1", "paint")
        box(x, 0.37, z - 0.86, 2.6, 0.47, 4.6, "#556e7a", "glass")
        box(x, 0.83, z - 1.03, 2.68, 0.18, 4.7, "#e6d6b6")
        box(x, 0.71, z - 2.1, 0.10, 3.35, 0.12, "#b8c4cc", "metal")
        mesh.face(((x, 1.1, z - 2.1), (x + 2.25, 1.1, z - 2.1), (x, 3.9, z - 2.1)), (0, 0, 1), "#ddd5bb", "walls")
    for x in range(west - 20, 60, 24):
        for z in (north - 18, south + 17):
            box(x, -0.1, z + rng.uniform(-6, 6), rng.uniform(6, 13), rng.uniform(11, 29), 8, "#778992", "walls")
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


FLEET = {
    "velocity": {"paint": "#19a896", "trim": "#89e3c9", "roof": 1.10, "nose": 0.56, "cabin": 0.20, "wing": False},
    "apex": {"paint": "#a644d4", "trim": "#e8b2ff", "roof": 0.96, "nose": 0.48, "cabin": -0.18, "wing": True},
    "coastline": {"paint": "#e28d30", "trim": "#fff0a9", "roof": 1.23, "nose": 0.68, "cabin": -0.46, "wing": False},
}


def make_traffic_car(style):
    mesh = Mesh()
    color, trim = style["paint"], style["trim"]

    def panel(points, color, surface):
        a, b, c = points[:3]
        u = [b[i] - a[i] for i in range(3)]
        v = [c[i] - a[i] for i in range(3)]
        normal = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
        length = math.hypot(*normal)
        if length > 0.00001:
            mesh.face(points, tuple(value / length for value in normal), color, surface)

    def shell(rings, paint, surface, dark_top=False):
        count = len(rings[0])
        panel(tuple(reversed(rings[0])), paint, surface)
        panel(rings[-1], paint, surface)
        for segment, (rear, front) in enumerate(zip(rings, rings[1:])):
            for i in range(count):
                j = (i + 1) % count
                roof_panel = dark_top and segment == 1 and i == 1
                panel((rear[i], rear[j], front[j], front[i]),
                      color if roof_panel else paint, "sports_paint" if roof_panel else surface)

    chassis = []
    for z, belt, top in ((-2.16, 0.78, 0.62), (-1.72, 0.96, 0.75), (-1.22, 1.00, 0.82),
                         (-0.28, 0.91, 0.74), (0.79, 0.91, 0.72), (1.36, 0.98, 0.72),
                         (1.90, 0.95, style["nose"] + 0.08), (2.20, 0.79, style["nose"])):
        chassis.append([(x, y, z) for x, y in (
            (-belt * 0.87, 0.245), (belt * 0.87, 0.245), (belt, 0.40), (belt, top - 0.11),
            (belt * 0.78, top), (-belt * 0.78, top), (-belt, top - 0.11), (-belt, 0.40))])
    shell(chassis, color, "sports_paint")

    cabin = []
    for z, base, roof_w, roof_y in ((-1.22, 0.74, 0.68, 0.79), (-0.57, 0.76, 0.56, style["roof"]),
                                  (0.17, 0.70, 0.53, style["roof"] - 0.01), (0.92, 0.68, 0.65, 0.73)):
        z += style["cabin"]
        cabin.append([(-base, 0.71, z), (-roof_w, roof_y, z), (roof_w, roof_y, z), (base, 0.71, z)])
    # The canopy rings wind counter-clockwise when viewed from the rear.
    shell([list(reversed(ring)) for ring in cabin], "#263a48", "glass", dark_top=True)
    for side in (-1, 1):
        for z in (-1.35, 1.28):
            for i in range(14):
                a, b = (math.tau * j / 14 for j in (i, i + 1))
                def wheel_point(angle, radius, x):
                    return (side * x, 0.342 + math.cos(angle) * radius, z + math.sin(angle) * radius)

                tire = (wheel_point(a, 0.335, 0.79), wheel_point(b, 0.335, 0.79),
                        wheel_point(b, 0.335, 1.012), wheel_point(a, 0.335, 1.012))
                face = (wheel_point(a, 0.335, 1.012), wheel_point(b, 0.335, 1.012),
                        wheel_point(b, 0.245, 1.027), wheel_point(a, 0.245, 1.027))
                rim = (wheel_point(a, 0.245, 1.027), wheel_point(b, 0.245, 1.027),
                       (side * 1.04, 0.342, z))
                for points, shade, surface in ((tire, "#1b2028", "paint"), (face, "#292c35", "paint"),
                                               (rim, "#acbaca" if i % 2 == 0 else "#45515e", "metal")):
                    panel(points if side > 0 else tuple(reversed(points)), shade, surface)
        panel([(side * x, y, z) for x, y, z in ((0.43, style["nose"] - 0.10, 2.18),
               (0.74, style["nose"] - 0.10, 2.17), (0.83, style["nose"] - 0.015, 2.04),
               (0.48, style["nose"] - 0.015, 2.16))][::side], "#f5f7ff", "lamp")
        mesh.box(side * 0.56, style["nose"] - 0.082, 2.205, 0.29, 0.031, 0.025, "#f5f7ff", "lamp")
        mesh.box(side * 0.62, 0.46, -2.17, 0.40, 0.055, 0.049, "#fb516a")
        mesh.box(side * 0.71, 0.32, -0.55, 0.45, 0.11, 0.70, "#263644")
        mesh.box(side * 0.76, 0.73, 0.44 + style["cabin"], 0.18, 0.11, 0.067, "#30394b")
        mesh.box(side * 0.84, 0.81, 0.44 + style["cabin"], 0.18, 0.078, 0.15, color, "sports_paint")
        mesh.box(side * 0.38, 0.724, 1.22, 0.16, 0.012, 0.18, "#283e47")
    mesh.box(0, 0.272, -2.19, 1.47, 0.122, 0.075, "#202935")
    mesh.box(0, 0.285, 2.16, 1.32, 0.14, 0.094, "#202935")
    if style["wing"]:
        for x in (-0.54, 0.54):
            mesh.box(x, 0.72, -1.78, 0.082, 0.26, 0.15, "#30394b")
        mesh.box(0, 0.96, -1.81, 1.92, 0.071, 0.31, "#30394b")
        mesh.box(0, 0.984, -1.96, 1.92, 0.03, 0.042, trim)
    else:
        mesh.box(0, 0.70, -1.93, 1.46, 0.039, 0.15, color, "sports_paint")
    return mesh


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


def make_pulse():
    mesh = Mesh()
    mesh.box(0, -0.025, 0.5, 0.05, 0.05, 1.0, "#ffdc7e")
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
    for points, normal, color, _, light, _ in flat + sorted(raised, key=depth):
        nx, ny, nz = normal
        if nx + nz + ny * 0.6 > 0:
            draw.polygon([project(p) for p in points], fill=tuple(round(value * light) for value in color))
    image.save(OUT / "open_city_cover.jpg", quality=92, optimize=True)


def make_audio(name, seconds, sample):
    sample_rate = 24000
    data = [int(32600 * max(-1, min(1, sample(i / sample_rate)))) for i in range(int(sample_rate * seconds))]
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


def make_sounds():
    noise = random.Random(880)
    make_audio("engine_loop", 1.0, engine_wave)
    make_audio("checkpoint_tone", 0.24, checkpoint_wave)
    make_audio("street_ambience", 4.0, lambda t: 0.03 * math.sin(math.tau * 47 * t)
               + noise.uniform(-0.035, 0.035) * (0.7 + 0.3 * math.cos(math.tau * 0.25 * t)))
    make_audio("door_latch", 0.24, lambda t: (noise.uniform(-0.60, 0.60) + 0.36 * math.sin(math.tau * 114 * t))
               * min(1, t * 230) * math.exp(-28 * t))
    for index, weight in enumerate((0.84, 0.93, 0.90, 1.0), 1):
        grit = random.Random(184 + index)
        low = 0

        def pavement(t):
            nonlocal low
            grain = grit.uniform(-1, 1)
            low += 0.065 * (grain - low)
            heel = math.sin(math.tau * (84 - index * 3) * t) * math.exp(-42 * t)
            toe_time = max(0, t - 0.047 - index * 0.003)
            scuff = math.sin(min(1, toe_time * 24) * math.pi) * math.exp(-22 * toe_time)
            return weight * (min(1, t * 350) * (0.51 * heel + low * math.exp(-32 * t))
                             + scuff * (0.12 * grain + 0.42 * low))

        make_audio(f"footstep_{index}", 0.17, pavement)
    make_audio("horn", 0.42, lambda t: (0.32 * math.sin(math.tau * 420 * t) + 0.22 * math.sin(math.tau * 501 * t))
               * min(1, t * 60, (0.42 - t) * 25))
    make_audio("punch", 0.18, lambda t: (0.42 * math.sin(math.tau * 93 * t) + noise.uniform(-0.25, 0.25))
               * min(1, t * 500) * math.exp(-29 * t))
    make_audio("swing", 0.16, lambda t: noise.uniform(-0.19, 0.19) * math.sin(math.pi * t / 0.16) * math.exp(-8 * t))
    make_audio("pulse", 0.23, lambda t: 0.43 * math.sin(math.tau * (920 * t - 1400 * t * t))
               * min(1, t * 260) * math.exp(-19 * t))
    make_audio("scatter", 0.27, lambda t: (0.3 * math.sin(math.tau * (580 * t - 720 * t * t))
                                             + noise.uniform(-0.26, 0.26)) * min(1, t * 350) * math.exp(-16 * t))
    make_audio("splash", 0.36, lambda t: (0.15 * math.sin(math.tau * (200 * t + 750 * t * t))
                                            + noise.uniform(-0.27, 0.27)) * min(1, t * 95) * math.exp(-11 * t))


if __name__ == "__main__":
    RUNTIME.mkdir(parents=True, exist_ok=True)
    city = make_city()
    city.write("city_block", chunk_size=112)
    make_checkpoint().write("checkpoint", unlit=True)
    for name, style in FLEET.items():
        make_traffic_car(style).write("traffic_" + name)
    make_blaster().write("blaster_pulse")
    make_blaster(scatter=True).write("blaster_scatter")
    make_pulse().write("pulse", unlit=True)
    make_ripple().write("ripple", unlit=True)
    make_cover(city)
    make_sounds()
    shutil.copyfile(OUT / "CREDITS.md", RUNTIME / "CREDITS.md")
