"""Build offline rider helpers and the remaining non-sport bikes for the GLB assembler."""
from build_open_city_assets import Mesh

SPECS = [('superbike', '#ff536d', 2.15), ('naked', '#51e7c5', 2.05),
         ('scooter', '#ffc46b', 1.95), ('cruiser', '#9389ff', 2.45),
         ('apexBike', '#51a8ff', 2.19), ('cometBike', '#efbc49', 2.06)]


def build(output):
    parts = []
    for name, color, length in SPECS:
        mesh = Mesh()
        for z in (-length * .34, length * .34):
            # Rings in the YZ plane form tires with visible metallic hubs.
            import math
            for i in range(16):
                a, b = (math.tau * n / 16 for n in (i, i + 1))
                for side in (-1, 1):
                    points = [(side * .115, .34 + math.sin(t) * r, z + math.cos(t) * r)
                              for t, r in ((a, .32), (b, .32), (b, .15), (a, .15))]
                    mesh.face(points[::side], (side, 0, 0), '#20252c', 'car_rubber')
                mesh.box(0, .26, z, .25, .16, .16, '#bac7cf', 'metal')
        mesh.box(0, .42, 0, .28, .20, length * .65, '#455261', 'metal')
        mesh.box(0, .74, -.20, .43, .13, .64, '#202934', 'car_rubber')
        mesh.box(0, .63, .28, .47, .35, .55, color, 'car_paint')
        if name in ('superbike', 'apexBike', 'cometBike'):
            mesh.box(0, .48, .60, .55, .48, .38, color, 'car_paint')
            mesh.box(0, 1.04, .64, .39, .19, .10, '#416274', 'glass')
            if name != 'superbike':
                for side in (-1, 1):
                    mesh.box(side * .27, .56, .40, .09, .18, .65, '#263444', 'metal')
                    mesh.box(side * .13, .88, .80, .12, .075, .09, '#e6f9ff', 'car_head')
                mesh.box(0, .76, -.59, .34, .12, .38, color, 'car_paint')
        if name == 'scooter':
            mesh.box(0, .36, .58, .50, .67, .16, color, 'car_paint')
        if name == 'cruiser':
            mesh.box(.22, .36, -.28, .10, .09, .84, '#bdc9cf', 'metal')
        mesh.box(0, .34, length * .34, .12, .64, .09, '#bec7ca', 'metal')
        mesh.box(0, 1.00, .51, .75, .07, .08, '#3c4650', 'metal')
        mesh.box(0, .91, .67, .28, .11, .08, '#e6f9ff', 'car_head')
        mesh.box(0, .78, -.68, .24, .07, .06, '#ff364e', 'car_tail')
        if name not in ('superbike', 'apexBike', 'cometBike'):
            parts.append((name, mesh, None, None))
        rider = Mesh()
        rider.box(0, .88, -.18, .40, .48, .28, '#25394b')
        rider.box(0, 1.36, -.08, .29, .31, .30, color, 'sports_paint')
        rider.box(0, 1.45, .08, .25, .09, .02, '#273344', 'glass')
        for side in (-1, 1):
            rider.box(side * .26, .50, -.10, .15, .43, .18, '#28323f')
            rider.box(side * .25, 1.03, .18, .12, .12, .62, '#25394b')
        parts.append((name + '_rider', rider, None, None))
    Mesh().write('bike_helpers', parts=parts, output=output)


if __name__ == '__main__':
    raise SystemExit("Use: node scripts/prepare_open_city_bikes.mjs <tools-workspace>")
