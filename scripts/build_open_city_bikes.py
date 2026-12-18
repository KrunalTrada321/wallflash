"""Build offline sport-bike riders for the GLB assembler."""
from build_open_city_assets import Mesh

SPECS = [('superbike', '#ff536d'), ('apexBike', '#51a8ff'), ('cometBike', '#efbc49')]


def build(output):
    parts = []
    for name, color in SPECS:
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
