"""Build stunt geometry from the same profiles used by drivingTerrain.ts.

Run with Python + Pillow. This only regenerates stunt_ramps.glb.
"""
import json
import math
from build_open_city_assets import Mesh, ROOT, SCENE_MODELS

STUNTS = json.loads((ROOT / 'src/Games/OpenCity/stunts.json').read_text())


def build_stunts():
    mesh = Mesh()
    for stunt in STUNTS:
        sin, cos = math.sin(stunt['yaw']), math.cos(stunt['yaw'])
        base = 0.18 if stunt['id'] == 'island-jump' else 0.005
        half = stunt['width'] / 2
        length = stunt['length']

        def point(side, along, height):
            return (stunt['x'] + sin * along + cos * side,
                    base + height, stunt['z'] + cos * along - sin * side)

        def height(t):
            return stunt['height'] * (t if stunt['kind'] == 'ramp' else math.sin(t * math.pi))

        for i in range(16):
            a, b = i / 16, (i + 1) / 16
            ha, hb = height(a), height(b)
            slope = (hb - ha) / (length / 16)
            norm = math.sqrt(1 + slope * slope)
            normal = (-sin * slope / norm, 1 / norm, -cos * slope / norm)
            # Alternate broad hazard stripes across the entire driving surface.
            color = '#ffd337' if i % 4 < 2 else '#202832'
            mesh.face([point(-half, a * length, ha), point(-half, b * length, hb),
                       point(half, b * length, hb), point(half, a * length, ha)], normal, color, 'paint')
            for side in [-1, 1]:
                edge = side * half
                inner = edge - side * 0.22
                left, right = sorted([edge, inner])
                mesh.face([point(left, a * length, ha + 0.012), point(left, b * length, hb + 0.012),
                           point(right, b * length, hb + 0.012), point(right, a * length, ha + 0.012)],
                          normal, '#ffcf30', 'lamp')
                points = [point(side * half, a * length, 0), point(side * half, b * length, 0),
                          point(side * half, b * length, hb), point(side * half, a * length, ha)]
                if side > 0:
                    points.reverse()
                mesh.face(points, (side * cos, 0, -side * sin), '#526273', 'metal')
        if stunt['kind'] == 'ramp':
            mesh.face([point(-half, length, 0), point(half, length, 0),
                       point(half, length, stunt['height']), point(-half, length, stunt['height'])],
                      (sin, 0, cos), '#526273', 'metal')
        for side in [-1, 1]:
            for along in [0, length]:
                x, _, z = point(side * (half + 0.45), along, 0)
                mesh.box(x, base, z, 0.24, 1.05, 0.24, '#202832', 'metal')
                mesh.box(x, base + 0.75, z, 0.3, 0.28, 0.3, '#ffbc29', 'lamp')
    return mesh


if __name__ == '__main__':
    SCENE_MODELS.mkdir(parents=True, exist_ok=True)
    build_stunts().write('stunt_ramps', output=SCENE_MODELS)
