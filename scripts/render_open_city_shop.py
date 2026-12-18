"""Render wallet thumbnails from the shipped glTF models.

Requires NumPy, Pillow, ModernGL and an OpenGL context.
"""

import io
import json
import re
import struct
from pathlib import Path

import moderngl
import numpy as np
from PIL import Image


ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / 'src/assets/game/open-city'
RUNTIME = ASSETS / 'runtime/open-city'
PREVIEWS = ASSETS / 'shop'
DTYPES = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
COMPONENTS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}

VERTEX_SHADER = """
#version 330
in vec3 position;
in vec3 normal;
in vec3 color;
in vec2 uv;
uniform mat3 camera;
uniform vec3 center;
uniform vec3 extent;
out vec3 surfaceNormal;
out vec3 vertexColor;
out vec2 texcoord;
void main() {
    vec3 point = (camera * position - center) / extent;
    gl_Position = vec4(point.xy, -point.z, 1);
    surfaceNormal = normal;
    vertexColor = color;
    texcoord = uv;
}
"""

FRAGMENT_SHADER = """
#version 330
in vec3 surfaceNormal;
in vec3 vertexColor;
in vec2 texcoord;
uniform sampler2D baseTexture;
uniform vec4 baseColor;
uniform vec3 emission;
uniform float metal;
out vec4 pixel;
void main() {
    vec4 sampleColor = texture(baseTexture, texcoord);
    vec3 normal = normalize(surfaceNormal);
    vec3 key = normalize(vec3(2, 5, 4));
    vec3 fill = normalize(vec3(-5, 3, 1));
    vec3 rim = normalize(vec3(1, 4, -4));
    float diffuse = 0.52 + 0.65 * max(0, dot(normal, key))
                       + 0.24 * max(0, dot(normal, fill))
                       + 0.35 * max(0, dot(normal, rim));
    float sheen = pow(max(0, dot(normal, normalize(vec3(1, 2, 2)))), 18) * metal * 0.18;
    vec3 color = pow(sampleColor.rgb, vec3(2.2)) * vertexColor * baseColor.rgb * diffuse + sheen + emission;
    pixel = vec4(pow(max(color, vec3(0)), vec3(1 / 2.2)), sampleColor.a * baseColor.a);
}
"""


def rotation(quaternion):
    x, y, z, w = quaternion
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])


class Model:
    def __init__(self, path):
        data = path.read_bytes()
        size = struct.unpack_from('<I', data, 12)[0]
        self.doc = json.loads(data[20:20 + size])
        self.binary = data[28 + size:]
        self.texture_cache = {}

    def accessor(self, index):
        accessor = self.doc['accessors'][index]
        view = self.doc['bufferViews'][accessor['bufferView']]
        dtype = np.dtype(DTYPES[accessor['componentType']])
        columns = COMPONENTS[accessor['type']]
        offset = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
        result = np.ndarray((accessor['count'], columns), dtype, self.binary, offset,
                            (view.get('byteStride', columns * dtype.itemsize), dtype.itemsize))
        if accessor.get('normalized', False):
            return result.astype(np.float32) / np.iinfo(dtype).max
        return result

    def texture(self, index):
        if index not in self.texture_cache:
            image = self.doc['images'][self.doc['textures'][index]['source']]
            view = self.doc['bufferViews'][image['bufferView']]
            start = view.get('byteOffset', 0)
            source = Image.open(io.BytesIO(self.binary[start:start + view['byteLength']])).convert('RGBA')
            self.texture_cache[index] = source
        return self.texture_cache[index]

    def primitives(self, root_name=None, outfit=None):
        nodes = self.doc['nodes']
        roots = self.doc['scenes'][self.doc.get('scene', 0)]['nodes']
        if root_name:
            roots = [i for i in roots if nodes[i].get('name') == root_name]
            if len(roots) != 1:
                raise ValueError(f'Expected one model node named {root_name}')
        pose = {}
        if outfit:
            idle = next(clip for clip in self.doc['animations'] if clip['name'] == 'Man_Idle')
            for channel in idle['channels']:
                target = channel['target']
                sampler = idle['samplers'][channel['sampler']]
                pose.setdefault(target['node'], {})[target['path']] = self.accessor(sampler['output'])[0]

        transforms = {}

        def visit(index, parent):
            node = nodes[index]
            if 'matrix' in node:
                local = np.array(node['matrix']).reshape(4, 4).T
            else:
                properties = {**node, **pose.get(index, {})}
                local = np.eye(4)
                local[:3, :3] = rotation(properties.get('rotation', [0, 0, 0, 1]))
                local[:3, :3] *= properties.get('scale', [1, 1, 1])
                local[:3, 3] = properties.get('translation', [0, 0, 0])
            transforms[index] = parent @ local
            for child in node.get('children', []):
                visit(child, transforms[index])

        for root in roots:
            visit(root, np.eye(4))

        for index, transform in transforms.items():
            node = nodes[index]
            if 'mesh' not in node or (outfit and not outfit['accessories'] and
                                     node.get('name') in ('Sunglasses', 'Gold curb chain')):
                continue
            for primitive in self.doc['meshes'][node['mesh']]['primitives']:
                attrs = {name: self.accessor(value) for name, value in primitive['attributes'].items()}
                position = np.c_[attrs['POSITION'], np.ones(len(attrs['POSITION']))]
                normals = attrs.get('NORMAL')
                if 'skin' in node:
                    skin = self.doc['skins'][node['skin']]
                    bind = self.accessor(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
                    joints = np.array([transforms[joint] for joint in skin['joints']]) @ bind
                    matrices = (joints[attrs['JOINTS_0']] * attrs['WEIGHTS_0'][:, :, None, None]).sum(axis=1)
                    position = np.einsum('nij,nj->ni', matrices, position)
                    normals = np.einsum('nij,nj->ni', matrices[:, :3, :3], normals)
                else:
                    position = position @ transform.T
                    if normals is not None:
                        normals = normals @ np.linalg.inv(transform[:3, :3])
                if normals is not None:
                    normals /= np.maximum(1e-8, np.linalg.norm(normals, axis=1, keepdims=True))
                source = self.doc['materials'][primitive['material']]
                pbr = source.get('pbrMetallicRoughness', {})
                factor = pbr.get('baseColorFactor', [1, 1, 1, 1])
                color = attrs.get('COLOR_0')
                if outfit and source.get('name') in ('Shirt', 'Pants'):
                    color = np.minimum(1, color * outfit[source['name'].lower()][:3])
                texture = pbr.get('baseColorTexture')
                if normals is None:
                    raise ValueError(f'Missing mesh normals on {node.get("name")}')
                color = color[:, :3] if color is not None else np.ones((len(position), 3))
                uv = attrs.get('TEXCOORD_0', np.zeros((len(position), 2)))
                yield {
                    'vertices': np.column_stack((position[:, :3], normals, color, uv)).astype('f4'),
                    'indices': self.accessor(primitive['indices']).ravel().astype('u4'),
                    'factor': factor,
                    'texture': self.texture(texture['index']) if texture else None,
                    'metal': pbr.get('metallicFactor', 1),
                    'emission': source.get('emissiveFactor', [0, 0, 0]),
                }


def view_basis(direction):
    z = np.asarray(direction, dtype=float)
    z /= np.linalg.norm(z)
    x = np.cross([0, 1, 0], z)
    x /= np.linalg.norm(x)
    return np.column_stack((x, np.cross(z, x), z))


def render(context, program, buffer, name, primitives, direction):
    points = np.concatenate([primitive['vertices'][:, :3] for primitive in primitives])
    basis = view_basis(direction)
    projected = points @ basis
    lower, upper = projected.min(axis=0), projected.max(axis=0)
    width, height, depth = upper - lower
    aspect = buffer.width / buffer.height
    half_height = max(height, width / aspect) * 0.58
    program['camera'].write(basis.astype('f4').tobytes())
    program['center'].value = tuple((upper + lower) * 0.5)
    program['extent'].value = (half_height * aspect, half_height, depth * 0.55)
    buffer.use()
    buffer.clear(0, 0, 0, 0)
    for primitive in primitives:
        positions = context.buffer(primitive['vertices'].tobytes())
        indices = context.buffer(primitive['indices'].tobytes())
        mesh = context.vertex_array(program, [(positions, '3f 3f 3f 2f', 'position', 'normal', 'color', 'uv')], indices)
        source = primitive['texture'] or Image.new('RGBA', (1, 1), 'white')
        texture = context.texture(source.size, 4, source.tobytes())
        texture.use()
        program['baseColor'].value = primitive['factor']
        program['emission'].value = primitive['emission']
        program['metal'].value = primitive['metal']
        mesh.render(moderngl.TRIANGLES)
        for resource in (mesh, indices, positions, texture):
            resource.release()
    image = Image.frombytes('RGBA', buffer.size, buffer.read(components=4)).transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    image.resize((380, 248), Image.Resampling.LANCZOS).save(PREVIEWS / f'{name}.png', optimize=True)


if __name__ == '__main__':
    PREVIEWS.mkdir(exist_ok=True)
    context = moderngl.create_standalone_context()
    context.enable(moderngl.DEPTH_TEST)
    program = context.program(vertex_shader=VERTEX_SHADER, fragment_shader=FRAGMENT_SHADER)
    buffer = context.simple_framebuffer((760, 496))
    try:
        for model, entries in {
            'car': {'ferrari': None},
            'car_pack_fleet': {'touring': 'owned_touring', 'pickup': 'owned_pickup', 'apex': 'owned_apex'},
            'player_bikes': dict.fromkeys(('superbike', 'apexBike', 'cometBike')),
            'dispatch_boat': {'boat': None},
            'dispatch_helicopter': {'helicopter': None},
        }.items():
            asset = Model((ASSETS / 'scene' if model == 'player_bikes' else RUNTIME) / f'{model}.glb')
            for name, node in entries.items():
                parts = list(asset.primitives(name if model == 'player_bikes' else node))
                if name == 'helicopter':
                    for rotor in Model(RUNTIME / 'helicopter_rotor.glb').primitives():
                        rotor['vertices'][:, :3] += [0, 1.75, 0.11]
                        parts.append(rotor)
                render(context, program, buffer, name, parts, (1.7, 1.1, 2.65))

        source = (ROOT / 'src/Games/OpenCity/outfits.ts').read_text(encoding='utf-8')
        outfits = re.findall(r'(\w+):\s*\{[^{}]*?shirt:\s*(\[[^\]]+\]),\s*pants:\s*(\[[^\]]+\]),\s*accessories:\s*(true|false)', source)
        player = Model(ASSETS / 'scene/player-npc-04.glb')
        for name, shirt, pants, accessories in outfits:
            outfit = {'shirt': json.loads(shirt), 'pants': json.loads(pants), 'accessories': accessories == 'true'}
            render(context, program, buffer, name, list(player.primitives(outfit=outfit)), (0.9, 0.36, 3))
    finally:
        context.release()
