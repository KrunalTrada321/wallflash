"""Bake transparent mobile tree LODs from the full-detail Poly Haven glTFs."""

import argparse
import json
from pathlib import Path

import moderngl
import numpy as np
from PIL import Image


VERTEX = """#version 330
in vec3 position;
in vec3 normal;
in vec2 uv;
uniform mat4 projection;
uniform vec2 uvScale;
uniform vec2 uvOffset;
out vec3 N;
out vec2 Tex;
void main() {
    N = normal;
    Tex = uv * uvScale + uvOffset;
    gl_Position = projection * vec4(position, 1.0);
}
"""

FRAGMENT = """#version 330
in vec3 N;
in vec2 Tex;
uniform sampler2D photo;
out vec4 color;
void main() {
    vec4 albedo = texture(photo, Tex);
    if (albedo.a < .45) discard;
    vec3 normal = normalize(N) * (gl_FrontFacing ? 1. : -1.);
    float facing = (normal.y + 1.) * .5;
    float direct = max(0., dot(normal, normalize(vec3(-.46,.8,-.36))));
    vec3 light = mix(vec3(.46,.55,.47),vec3(.93,1.02,.83),facing) + direct*vec3(.44,.41,.32);
    color = vec4(albedo.rgb * light, 1.);
}
"""


def read_accessor(data, buffers, index):
    entry = data["accessors"][index]
    view = data["bufferViews"][entry["bufferView"]]
    dtype = np.dtype({5123: "<u2", 5125: "<u4", 5126: "<f4"}[entry["componentType"]])
    width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[entry["type"]]
    return np.ndarray((entry["count"], width), dtype=dtype, buffer=buffers[view["buffer"]],
                      offset=view.get("byteOffset", 0) + entry.get("byteOffset", 0),
                      strides=(view.get("byteStride", width * dtype.itemsize), dtype.itemsize))


def bake(ctx, program, cache, name, yaw):
    directory = cache / name
    doc = json.loads((directory / f"{name}.gltf").read_text(encoding="utf-8"))
    buffers = [(directory / entry["uri"]).read_bytes() for entry in doc["buffers"]]
    parts = doc["meshes"][0]["primitives"]
    positions = [read_accessor(doc, buffers, p["attributes"]["POSITION"]) for p in parts]
    cosine, sine = np.cos(yaw), np.sin(yaw)
    basis = np.array([[cosine, 0, sine], [0, 1, 0], [-sine, 0, cosine]])
    bounds = np.concatenate([p @ basis.T for p in positions])
    low, high = bounds.min(axis=0), bounds.max(axis=0)
    low[:2] -= .06
    high[:2] += .06
    projection = np.eye(4)
    scale = 2 / (high - low)
    projection[:3, :3] = scale[:, None] * basis
    projection[:3, 3] = -(high + low) / (high - low)
    width = 700
    height = round(width * (high[1] - low[1]) / (high[0] - low[0]))
    frame = ctx.simple_framebuffer((width, height), components=4, samples=4)
    output = ctx.simple_framebuffer((width, height), components=4)
    frame.use()
    frame.clear(0, 0, 0, 0)
    program["projection"].write(projection.T.astype("f4").tobytes())

    for part, pos in zip(parts, positions):
        attrs = part["attributes"]
        normal = read_accessor(doc, buffers, attrs["NORMAL"])
        uv = read_accessor(doc, buffers, attrs["TEXCOORD_0"])
        indices = read_accessor(doc, buffers, part["indices"]).astype("<u4")
        image_info = doc["materials"][part["material"]]["pbrMetallicRoughness"]["baseColorTexture"]
        image_id = doc["textures"][image_info["index"]]["source"]
        transform = image_info.get("extensions", {}).get("KHR_texture_transform", {})
        program["uvScale"].value = tuple(transform.get("scale", [1, 1]))
        program["uvOffset"].value = tuple(transform.get("offset", [0, 0]))
        with Image.open(directory / doc["images"][image_id]["uri"]) as image:
            image = image.convert("RGBA")
            tex = ctx.texture(image.size, 4, image.tobytes())
        tex.build_mipmaps()
        tex.anisotropy = 8
        tex.use(0)
        vertex_data = np.concatenate([pos, normal, uv], axis=1).astype("<f4")
        vertex_buffer = ctx.buffer(vertex_data.tobytes())
        index_buffer = ctx.buffer(indices.tobytes())
        vao = ctx.vertex_array(program, [(vertex_buffer, "3f 3f 2f", "position", "normal", "uv")],
                               index_buffer, index_element_size=4)
        vao.render()
        vao.release()
        vertex_buffer.release()
        index_buffer.release()
        tex.release()

    ctx.copy_framebuffer(output, frame)
    image = Image.frombytes("RGBA", (width, height), output.read(components=4)).transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    # MSAA resolves over transparent black. Un-premultiply its edge texels
    # and extend colour into transparent areas to prevent dark mip fringes.
    pixels = np.asarray(image).copy()
    alpha = pixels[..., 3]
    edge = (alpha > 0) & (alpha < 255)
    pixels[edge, :3] = np.minimum(255, np.rint(pixels[edge, :3].astype(float) * 255 / alpha[edge, None])).astype("u1")
    visible = alpha > 0
    for _ in range(4):
        for axis, offset in ((0, 1), (0, -1), (1, 1), (1, -1)):
            source = np.roll(visible, offset, axis)
            mask = source & ~visible
            pixels[mask, :3] = np.roll(pixels[..., :3], offset, axis)[mask]
            visible |= mask
    Image.fromarray(pixels).save(cache / f"{name}-card.png", optimize=True)
    frame.release()
    output.release()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    args = parser.parse_args()
    ctx = moderngl.create_standalone_context(require=330)
    ctx.enable(moderngl.DEPTH_TEST)
    program = ctx.program(vertex_shader=VERTEX, fragment_shader=FRAGMENT)
    for name, yaw in (("island_tree_01", .28), ("island_tree_02", -1.03)):
        bake(ctx, program, args.cache, name, yaw)


if __name__ == "__main__":
    main()
