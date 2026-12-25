"""Create Filament KTX1 cubemaps from the downloaded rainforest panorama."""

import argparse
import math
from pathlib import Path
import struct

import cv2
import numpy as np


MAGIC = b"\xabKTX 11\xbb\r\n\x1a\n"
DESTINATION = Path(__file__).resolve().parents[1] / "android/app/src/main/assets/jungle-run"


def cube_vectors(size, face):
    u, v = np.meshgrid((np.arange(size, dtype=np.float32) + .5) * (2 / size) - 1,
                       (np.arange(size, dtype=np.float32) + .5) * (2 / size) - 1)
    one = np.ones_like(u)
    faces = ((one, -v, -u), (-one, -v, u), (u, one, v), (u, -one, -v), (u, -v, one), (-u, -v, -one))
    directions = np.stack(faces[face], axis=-1)
    return directions / np.linalg.norm(directions, axis=-1, keepdims=True)


def sample(image, direction, longitude=0):
    u = (np.arctan2(direction[..., 0], direction[..., 2]) / (2 * np.pi) + .5 + longitude) % 1
    v = np.arccos(np.clip(direction[..., 1], -1, 1)) / np.pi
    return cv2.remap(image, (u * image.shape[1] - .5).astype(np.float32),
                     np.clip(v * image.shape[0] - .5, 0, image.shape[0] - 1).astype(np.float32),
                     cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)


def lighting_harmonics(image, longitude):
    height, width = 128, 256
    phi, theta = np.meshgrid((np.arange(width) + .5) * (2 * np.pi / width) - np.pi,
                             (np.arange(height) + .5) * (np.pi / height))
    x = np.sin(theta) * np.sin(phi)
    y = np.cos(theta)
    z = np.sin(theta) * np.cos(phi)
    radiance = sample(image, np.stack([x, y, z], axis=-1), longitude)
    basis = [np.full_like(x, .282095), -.488603 * y, .488603 * z, -.488603 * x,
             1.092548*x*y, -1.092548*y*z, .315392*(3*z*z-1), -1.092548*x*z, .546274*(x*x-y*y)]
    # Apply cosine convolution and the basis constants expected by Filament's
    # polynomial irradiance evaluation.
    sh_factors = [.282095, -.488603, .488603, -.488603, 1.092548, -1.092548, .315392, -1.092548, .546274]
    angular = np.sin(theta) * (2 * np.pi / width) * (np.pi / height)
    factors = [np.pi] + [2*np.pi/3]*3 + [np.pi/4]*5
    return np.asarray([np.sum(radiance * (term*angular)[..., None], axis=(0,1)) * factor*basis_factor
                       for term, factor, basis_factor in zip(basis, factors, sh_factors)])


def radical_inverse(value):
    result, step = 0, .5
    while value:
        result += (value & 1) * step
        value >>= 1
        step *= .5
    return result


def specular_face(image, n, roughness, longitude):
    if roughness == 0:
        return sample(image, n, longitude)
    reference = np.zeros_like(n)
    pole = np.abs(n[..., 2]) > .95
    reference[..., 0] = pole
    reference[..., 2] = ~pole
    u = np.cross(reference, n)
    u /= np.linalg.norm(u, axis=-1, keepdims=True)
    v = np.cross(n, u)
    colors = np.zeros_like(n)
    weights = np.zeros(n.shape[:2], dtype=np.float32)
    alpha2 = roughness ** 4
    for i in range(64):
        phi = 2 * np.pi * radical_inverse(i)
        p = (i + .5) / 64
        cos_theta = math.sqrt((1-p)/(1+(alpha2-1)*p))
        sin_theta = math.sqrt(1-cos_theta*cos_theta)
        half = u*(math.cos(phi)*sin_theta) + v*(math.sin(phi)*sin_theta) + n*cos_theta
        direction = 2*cos_theta*half - n
        weight = max(0, 2*cos_theta*cos_theta-1)
        if weight:
            colors += sample(image, direction, longitude) * weight
            weights += weight
    return colors / np.maximum(weights[...,None], 1e-6)


def pack_rgb11(rgb):
    half = np.clip(rgb, 0, 64512).astype("<f2").view("<u2").astype("<u4")
    red = (half[...,0] + 8) >> 4
    green = (half[...,1] + 8) >> 4
    blue = (half[...,2] + 16) >> 5
    return (red | (green << 11) | (blue << 22)).astype("<u4").tobytes()


def write_ktx(destination, size, levels, render_face, sh=None):
    info = b""
    if sh is not None:
        row = b"sh\0" + "\n".join(" ".join(f"{c:.8f}" for c in values) for values in sh).encode("ascii") + b"\0"
        info = struct.pack("<I", len(row)) + row + bytes((-len(row)) % 4)
    header = struct.pack("<13I", 0x04030201, 0x8C3A, 1, 0x1907, 0x8C3A, 0x8C3A, size, size, 0, 0, 6, levels, len(info))
    with destination.open("wb") as output:
        output.write(MAGIC + header + info)
        for level in range(levels):
            dimension = size >> level
            output.write(struct.pack("<I", dimension * dimension * 4))
            for face in range(6):
                output.write(pack_rgb11(render_face(cube_vectors(dimension, face), level)))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--output", type=Path, default=DESTINATION)
    args = parser.parse_args()
    image = cv2.imread(str(args.source), cv2.IMREAD_UNCHANGED)
    if image is None or len(image.shape) != 3 or image.shape[1] != image.shape[0] * 2:
        raise ValueError("Expected a 2:1 Radiance panorama")
    original = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
    exposure = .59 / np.percentile(np.max(original, axis=2), 85)
    linear = np.clip(original * exposure, 0, 16).astype(np.float32)
    longitude = .05
    args.output.mkdir(parents=True, exist_ok=True)
    write_ktx(args.output / "rainforest-sky.ktx", 256, 1,
              lambda n, _: sample(linear, n, longitude))
    write_ktx(args.output / "rainforest-ibl.ktx", 128, 5,
              lambda n, level: specular_face(linear, n, level / 4, longitude),
              lighting_harmonics(linear, longitude))


if __name__ == "__main__":
    main()
