"""Resize a texture from stdin and optionally tint the explorer's olive gear."""

import io
import sys
from PIL import Image

if sys.argv[1] == "--river-normal":
    import numpy as np

    size = 256
    u, v = np.meshgrid(np.arange(size) * (2 * np.pi / size), np.arange(size) * (2 * np.pi / size))
    du, dv = np.zeros_like(u), np.zeros_like(v)
    # Integer frequencies keep the normal map seamless as the UVs scroll.
    for kx, kz, phase, amplitude in [(3, 8, .35, .047), (-5, 9, 1.25, .021), (7, 13, 1.85, .012),
                                      (-9, 15, 2.17, .009), (16, 27, -.22, .004), (29, -23, 2.85, .002)]:
        slope = np.cos(u * kx + v * kz + phase) * amplitude
        du += kx * slope
        dv += kz * slope
    normal = np.stack([-du, -dv, np.ones_like(du)], axis=-1)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    Image.fromarray(np.rint((normal * .5 + .5) * 255).astype(np.uint8)).save(sys.stdout.buffer, "PNG")
    sys.exit(0)

image = Image.open(io.BytesIO(sys.stdin.buffer.read()))
size = int(sys.argv[1])
image.thumbnail((size, size), Image.Resampling.LANCZOS)
if len(sys.argv) > 2:
    mix = [float(value) for value in sys.argv[2:]]
    image = image.convert("RGB")

    def recolour(rgb):
        r, g, b = rgb
        mask = max(0, min(1, (g - b - 10) / 28, (g - r + 23) / 22, (g - 39) / 24, (192 - r) / 36))
        return tuple(max(0, min(255, round(c + shift * mask * max(75, g)))) for c, shift in zip(rgb, mix))

    image.putdata([recolour(pixel) for pixel in image.getdata()])

if "A" in image.getbands() or "transparency" in image.info:
    image.convert("RGBA").save(sys.stdout.buffer, "PNG", optimize=True)
else:
    image.convert("RGB").save(sys.stdout.buffer, "JPEG", quality=84, subsampling=0, optimize=True)
