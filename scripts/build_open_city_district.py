"""Build the airport district, mall interior, and day/night sky geometry."""

import json
import math
import random
from build_open_city_assets import Mesh, ROOT, SCENE_MODELS, broadleaf


DISTRICT = json.loads((ROOT / 'src/Games/OpenCity/westhaven.json').read_text())
EXPANSION = json.loads((ROOT / 'src/Games/OpenCity/expansion.json').read_text())
LETTERS = {
    'A': ('01110', '10001', '10001', '11111', '10001', '10001', '10001'),
    'E': ('11111', '10000', '10000', '11110', '10000', '10000', '11111'),
    'H': ('10001', '10001', '10001', '11111', '10001', '10001', '10001'),
    'I': ('11111', '00100', '00100', '00100', '00100', '00100', '11111'),
    'K': ('10001', '10010', '10100', '11000', '10100', '10010', '10001'),
    'L': ('10000', '10000', '10000', '10000', '10000', '10000', '11111'),
    'N': ('10001', '11001', '11001', '10101', '10011', '10011', '10001'),
    'S': ('01111', '10000', '10000', '01110', '00001', '00001', '11110'),
    'T': ('11111', '00100', '00100', '00100', '00100', '00100', '00100'),
    'V': ('10001', '10001', '10001', '10001', '10001', '01010', '00100'),
    'W': ('10001', '10001', '10001', '10101', '10101', '11011', '10001'),
    'Y': ('10001', '10001', '01010', '00100', '00100', '00100', '00100'),
}


def sign(mesh, name, x, y, z, size):
    width = (len(name) * 6 - 1) * size
    mesh.box(x - 0.10, y - size * .6, z, .18, size * 8.3, width + size, '#203642', 'metal')
    for glyph, letter in enumerate(name):
        for row, pixels in enumerate(LETTERS[letter]):
            for column, pixel in enumerate(pixels):
                if pixel == '1':
                    offset = (glyph * 6 + column) * size - width / 2
                    mesh.box(x, y + (6 - row) * size, z - offset, .10, size, size, '#d7f4ff', 'lamp')


def rectangle(mesh, left, right, north, south, y, color, material='paint'):
    mesh.face([(left, y, north), (left, y, south), (right, y, south), (right, y, north)],
              (0, 1, 0), color, material)


def build_airport():
    region, airport, mall = (DISTRICT[key] for key in ('bounds', 'airport', 'mall'))
    mesh = Mesh()
    rectangle(mesh, region['west'], region['east'] + 1, -240, 744, -0.012, '#50634b')
    rectangle(mesh, airport['west'], airport['east'], airport['north'], airport['south'], 0.019, '#7a8475')
    rectangle(mesh, -904, -743, -197, -128, 0.029, '#606970', 'road')
    rectangle(mesh, -815, -742, -123, 89, 0.024, '#686f73', 'road')
    for runway in DISTRICT['runways']:
        x, north, south, half = runway['x'], runway['north'], runway['south'], runway['width'] / 2
        rectangle(mesh, x - half, x + half, north, south, 0.044, '#303947', 'road')
        for z in range(north + 17, south - 9, 15):
            rectangle(mesh, x - 0.26, x + 0.26, z, z + 6, 0.051, '#efe9d7')
        for edge in [-1, 1]:
            for z in range(north + 2, south, 10):
                mesh.box(x + edge * (half + 0.7), 0.01, z, 0.34, 0.15, 0.34, '#80bcf3', 'lamp')
            for offset in range(2, int(half), 2):
                for end, direction in [(north, 1), (south, -1)]:
                    a, b = sorted((end + direction * 2, end + direction * 9))
                    stripe = x + edge * offset
                    rectangle(mesh, stripe - 0.34, stripe + 0.34, a, b, 0.052, '#fff6e3')
    road = EXPANSION['roads'][-1]
    for a, b in zip(road['points'], road['points'][1:]):
        dx, dz = b['x'] - a['x'], b['z'] - a['z']
        length = math.hypot(dx, dz)
        side = (dz / length, -dx / length)
        for width, y, color in [(road['width'] + 3, 0.023, '#a5a49c'), (road['width'], 0.029, '#3b454e')]:
            extent = width / 2
            mesh.face([(p['x'] + side[0] * sign * extent, y, p['z'] + side[1] * sign * extent)
                       for p, sign in [(a, -1), (b, -1), (b, 1), (a, 1)]], (0, 1, 0), color, 'road')
    rectangle(mesh, mall['west'] - 6, mall['east'] + 7, mall['north'] - 5, mall['south'] + 7, 0.032, '#b2aaa2', 'tile')
    mesh.box(-761, 0, 28, 27, 6.8, 39, '#748f9c', 'glass')
    mesh.box(-761, 6.8, 28, 31, 0.45, 42, '#d5d2c6', 'metal')
    sign(mesh, 'WESTHAVEN', -747.3, 4.6, 28, .2)
    mesh.box(-757, 0, -112, 16, 15, 16, '#bac9c8')
    mesh.box(-757, 15, -112, 19, 4, 18, '#739dad', 'glass')
    mesh.box(-757, 19, -112, 20, .6, 19, '#304757', 'metal')
    for x in [-902, -887]:
        mesh.box(x, 0, 73, 12, 7, 30, '#425361', 'metal')
        mesh.box(x, 7, 73, 14, .55, 32, '#a3acaa', 'metal')
    for x in range(-685, -599, 9):
        for z in (14, 96):
            mesh.box(x, 0.04, z, 1.8, .38, 1.8, '#364a51', 'metal')
            broadleaf(mesh, x, .42, z, 0.82, x * .7)
    for x in range(-730, -590, 16):
        mesh.box(x, .02, 107, .22, 4.8, .22, '#465764', 'metal')
        mesh.box(x, 4.62, 106.4, .46, .23, 1.32, '#d8e0e6', 'lamp')
    return mesh


def build_mall():
    config = DISTRICT['mall']
    west, east, north, south, height = [config[key] for key in ('west', 'east', 'north', 'south', 'floorHeight')]
    escalator = config['escalators']
    hz0, hz1 = escalator['north'], escalator['south']
    hx0, hx1 = escalator['upX'] - 1.8, escalator['downX'] + 1.8
    mid, depth = (north + south) / 2, south - north
    mall = Mesh()
    floor_patterns = [('#cabfa9', '#2e596b'), ('#cbb6a2', '#9c4d3d'), ('#acb5c5', '#4c4381'), ('#d6c8ab', '#416d58')]
    for level, (tile, accent) in enumerate(floor_patterns):
        y = level * height
        decks = [(west, east, north, south)] if level == 0 else [
            (west, hx0, north, south), (hx1, east, north, south),
            (hx0, hx1, north, hz0), (hx0, hx1, hz1, south),
        ]
        for x0, x1, z0, z1 in decks:
            mall.box((x0 + x1) / 2, y - 0.16, (z0 + z1) / 2, x1 - x0, 0.16, z1 - z0, tile, 'tile')
        for edge in (north, south):
            mall.box((west + east) / 2, y, edge, east - west, height, .45, '#9aacb3', 'glass')
            for x in range(west + 3, east, 5):
                mall.box(x, y, edge, .18, height, .58, '#2c414b', 'metal')
        mall.box(west, y, mid, .48, height, depth, '#607685', 'glass')
        storefronts = [(north, config['doorNorth']), (config['doorSouth'], south)] if level == 0 else [(north, south)]
        for a, b in storefronts:
            mall.box(east, y, (a + b) / 2, .50, height, b - a, '#7f9aa6', 'glass')
        for z in range(north + 3, south, 6):
            if level or z < config['doorNorth'] or z > config['doorSouth']:
                mall.box(east, y, z, .62, height, .17, '#243644', 'metal')
        if level:
            for x in (hx0, hx1):
                mall.box(x, y, (hz0 + hz1) / 2, .14, .92, hz1 - hz0, '#65848e', 'glass')
        for z in (north + 7, south - 8):
            for x in range(west + 7, east - 5, 12):
                mall.box(x, y, z, 8.7, 2.95, .38, accent)
                mall.box(x, y + 2.94, z, 8.7, .40, 1.2, '#f3d2a0', 'lamp')
                for side in (-1, 1):
                    mall.box(x + side * 3.95, y, z + (2 if z < mid else -2), .37, 2.85, 4.2, accent)
                mall.box(x, y, z + (1.3 if z < mid else -1.3), 3.5, .78, .82, '#414969', 'metal')
        for x in (-672, -660, -628, -615):
            mall.box(x, y + height - .22, mid, 1.1, .08, 28, '#fff0b0', 'lamp')
            for z in (29, 78):
                mall.box(x, y, z, 2.5, .42, 1.1, '#747681', 'metal')
        for ix, z in enumerate(range(68, 82, 4)):
            x = -621 + ix % 2 * 5
            if level == 1:
                mall.box(x, y, z, .22, .75, .22, '#374654', 'metal')
                mall.box(x, y + .75, z, 1.45, .08, 1.45, '#d99857')
                for side in (-1, 1):
                    mall.box(x + side, y, z, .55, .50, .55, '#ac574a')
            elif level == 2:
                mall.box(x, y, z, 1.05, 1.68, .8, '#623f90')
                mall.box(x, y + .92, z - .436, .81, .53, .08, '#a44ffe', 'lamp')
            elif level == 3:
                mall.box(x, y, z, 1.44, .45, 1.44, '#686a72')
                mall.box(x, y + .45, z, .93, 1.10, .86, '#54794d')
    mall.box((west + east) / 2, height * config['floors'], mid, east - west + 1, .58, depth + 1, '#314654', 'metal')
    mall.box(east + 1.5, 3.8, 53, 4.4, .35, 21, '#294a61', 'metal')
    mall.box(east + 3.69, 3.75, 53, .12, .12, 20, '#9ce4ff', 'lamp')
    sign(mall, 'SKYLINE', east + 3.84, 4.26, 53, .25)
    steps = 30
    rise = height / steps
    run = (hz1 - hz0) / steps
    for level in range(config['floors'] - 1):
        for x in (escalator['upX'], escalator['downX']):
            for step in range(steps):
                y, z = level * height + step * rise, hz0 + (step + .5) * run
                mall.box(x, y - .25, z, 2.35, rise + .25, run + .006, '#3a4753', 'metal')
                for side in (-1, 1):
                    mall.box(x + side * 1.22, y, z, .12, .9, run + .01, '#a3bdc2', 'glass')
    return mall


def escalator_treads():
    config = DISTRICT['mall']
    stairs = config['escalators']
    run = (stairs['south'] - stairs['north']) / 30
    rise = config['floorHeight'] / 30
    parts = []
    for level in range(config['floors'] - 1):
        for direction, x in [('up', stairs['upX']), ('down', stairs['downX'])]:
            belt = Mesh()
            for i in range(1, 29):
                y = level * config['floorHeight'] + (i + 1) * rise
                z = stairs['north'] + (i + .5) * run
                belt.box(x, y + .015, z - run * .38, 2.24, .025, .065, '#f5c243', 'lamp')
            parts.append((f'escalator_{direction}_{level}', belt, None, None))
    return parts


def disk(mesh, center, radius, color, scale_y=1):
    x, y, z = center
    theta = math.atan2(x, z)
    rx, rz = math.cos(theta), -math.sin(theta)
    border = [(x + rx * math.cos(t) * radius, y + math.sin(t) * radius * scale_y,
               z + rz * math.cos(t) * radius) for t in (math.tau * i / 40 for i in range(40))]
    mesh.face(border[::-1], (-math.sin(theta), 0, -math.cos(theta)), color, 'sky_overlay')


def build_sky(output=SCENE_MODELS):
    day, night, dome = Mesh(), Mesh(), Mesh()
    def dome_point(column, row):
        yaw = math.tau * column / 32
        pitch = math.pi * (row / 16 - .5)
        radius = 600 * math.cos(pitch)
        return (radius * math.sin(yaw), 600 * math.sin(pitch), radius * math.cos(yaw))

    for row in range(16):
        for column in range(32):
            a, b = dome_point(column, row), dome_point(column + 1, row)
            c, d = dome_point(column + 1, row + 1), dome_point(column, row + 1)
            points = [a, d, c, b]
            if row == 0:
                points.pop()
            elif row == 15:
                points.pop(2)
            norm = math.sqrt(sum(value * value for value in a))
            dome.face(points, tuple(-value / norm for value in a), '#ffffff')
    x, y, z = (326, 76, 183)
    for i, color in enumerate(('#b1cad9', '#c0cfda', '#d3d8d8', '#e4dfcc', '#f3e8c2', '#fff5cb', '#ffffea')):
        shrink = 29 - i * 3.25
        disk(day, (x * (1 - .002 * i), y, z * (1 - .002 * i)), shrink, color)
    theta = math.atan2(x, z)
    for i in range(12):
        angle = i * math.tau / 12
        def point(radius, a):
            return (x + math.cos(theta) * math.cos(a) * radius, y + math.sin(a) * radius,
                    z - math.sin(theta) * math.cos(a) * radius)
        day.face([point(23, angle + .04), point(40 if i % 3 == 0 else 33, angle), point(23, angle - .04)],
                 (-math.sin(theta), 0, -math.cos(theta)), '#d7dcd5', 'sky_overlay')
    mx, my, mz = (-245, 112, 295)
    disk(night, (mx, my, mz), 17, '#dbe4fa')
    disk(night, (mx * .996 + 6, my + 4, mz * .996 + 5), 15, '#121b30')
    randomizer = random.Random(33)
    for _ in range(390):
        angle = randomizer.random() * math.tau
        elevation = randomizer.uniform(.038, 1.52)
        distance = 430 * math.cos(elevation)
        x, y, z = math.sin(angle) * distance, 430 * math.sin(elevation), math.cos(angle) * distance
        size = randomizer.uniform(.16, .68)
        rx, rz = math.cos(angle) * size, -math.sin(angle) * size
        night.face([(x - rx, y - size, z - rz), (x - rx, y + size, z - rz),
                    (x + rx, y + size, z + rz), (x + rx, y - size, z + rz)],
                   (-math.sin(angle), 0, -math.cos(angle)), randomizer.choice(('#c2d5f3', '#ecf3ff', '#f4e7cd')), 'sky_overlay')
    Mesh().write('city_sky', unlit=True, parts=[
        ('sky_day', day, None, None), ('sky_night', night, None, None), ('sky_dome', dome, None, None),
    ], output=output)


if __name__ == '__main__':
    Mesh().write('westhaven', parts=[('airport_district', build_airport(), None, None),
                                   ('skyline_mall', build_mall(), None, None), *escalator_treads()], output=SCENE_MODELS)
    build_sky()
