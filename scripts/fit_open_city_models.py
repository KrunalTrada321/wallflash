"""Fit the player’s skinned riding pose and normalize the downloaded airport planes."""

import json
import struct
from pathlib import Path

import numpy as np
from scipy.spatial.transform import Rotation


SCENE = Path(__file__).resolve().parents[1] / 'src/assets/game/open-city/scene'


def read(path):
    data = path.read_bytes()
    size = struct.unpack_from('<I', data, 12)[0]
    return json.loads(data[20:20 + size]), bytearray(data[28 + size:])


def write(path, doc, binary):
    data = json.dumps(doc, separators=(',', ':')).encode()
    data += b' ' * (-len(data) % 4)
    path.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(data) + len(binary)) +
                     struct.pack('<I4s', len(data), b'JSON') + data +
                     struct.pack('<I4s', len(binary), b'BIN\x00') + binary)


def fit_plane(path, length):
    doc, binary = read(path)
    roots = doc['scenes'][0]['nodes']
    if doc['nodes'][roots[0]].get('name') == 'Aircraft ground alignment':
        return
    mesh = doc['meshes'][doc['nodes'][roots[0]]['mesh']]
    bounds = doc['accessors'][mesh['primitives'][0]['attributes']['POSITION']]
    scale = length / (bounds['max'][2] - bounds['min'][2])
    index = len(doc['nodes'])
    doc['nodes'].append({'name': 'Aircraft ground alignment', 'children': roots,
                         'scale': [scale] * 3, 'translation': [0, -bounds['min'][1] * scale, 0]})
    doc['scenes'][0]['nodes'] = [index]
    write(path, doc, binary)


def unit(vector):
    return vector / np.linalg.norm(vector)


def fit_player(path):
    doc, binary = read(path)
    if doc['animations'][-1]['name'] == 'OpenCity_Ride':
        animation = doc['animations'].pop()
        time = animation['samplers'][0]['input']
        first_view = doc['accessors'][time]['bufferView']
        del binary[doc['bufferViews'][first_view]['byteOffset']:]
        del doc['accessors'][time:]
        del doc['bufferViews'][first_view:]
    nodes = doc['nodes']
    parents = {node: parent for parent, item in enumerate(nodes) for node in item.get('children', [])}
    names = {node['name']: index for index, node in enumerate(nodes)}
    translations = [np.array(node.get('translation', [0, 0, 0])) for node in nodes]
    rotations = [Rotation.from_quat(node.get('rotation', [0, 0, 0, 1])) for node in nodes]
    scales = [np.array(node.get('scale', [1, 1, 1])) for node in nodes]

    def transform(index):
        if index is None:
            return np.zeros(3), Rotation.identity(), np.ones(3)
        origin, orientation, scale = transform(parents.get(index))
        return (origin + orientation.apply(translations[index] * scale),
                orientation * rotations[index], scale * scales[index])

    def move(name, destination):
        index = names[name]
        origin, rotation, scale = transform(parents.get(index))
        translations[index] = rotation.inv().apply(destination - origin) / scale

    def turn(name, rotation):
        index = names[name]
        parent = transform(parents.get(index))[1]
        rotations[index] = parent.inv() * rotation * parent * rotations[index]

    def joint(name):
        return transform(names[name])[0]

    def aim(name, previous, target):
        first, last = unit(previous), unit(target)
        axis = np.cross(first, last)
        if np.linalg.norm(axis) > 1e-7:
            turn(name, Rotation.from_rotvec(unit(axis) * np.arctan2(np.linalg.norm(axis), np.dot(first, last))))

    def bend(start, finish, upper, lower, pole):
        direction = unit(finish - start)
        length = np.clip(np.linalg.norm(finish - start), abs(upper - lower) + .01, upper + lower - .006)
        bend_direction = unit(pole - np.dot(pole, direction) * direction)
        along = (upper ** 2 - lower ** 2 + length ** 2) / (2 * length)
        return start + direction * along + bend_direction * np.sqrt(max(0, upper ** 2 - along ** 2))

    move('Body', np.array([0, .94, -.26]))
    turn('Abdomen', Rotation.from_euler('x', 28, degrees=True))
    turn('Head', Rotation.from_euler('x', -23, degrees=True))
    for suffix, side in (('L', 1), ('R', -1)):
        upper, lower, hand = ('UpperArm.' + suffix, 'LowerArm.' + suffix, 'Palm.' + suffix)
        shoulder, elbow, wrist = joint(upper), joint(lower), joint(hand)
        grip = np.array([side * .286, 1.07, .31])
        target_elbow = bend(shoulder, grip, np.linalg.norm(elbow - shoulder), np.linalg.norm(wrist - elbow),
                            np.array([side * .53, -.8, -.25]))
        aim(upper, elbow - shoulder, target_elbow - shoulder)
        elbow = joint(lower)
        aim(lower, joint(hand) - elbow, grip - elbow)
        aim(hand, joint('MiddleHand.' + suffix) - joint(hand), np.array([0, -.24, .97]))

        thigh, shin, foot = ('UpperLeg.' + suffix, 'LowerLeg.' + suffix, 'Foot.' + suffix)
        hip, knee = joint(thigh), joint(shin)
        peg = np.array([side * .235, .395, -.28])
        target_knee = bend(hip, peg, np.linalg.norm(knee - hip), .375, np.array([side * .65, 0, 1]))
        aim(thigh, knee - hip, target_knee - hip)
        knee = joint(shin)
        aim(shin, transform(names[shin])[1].apply([0, 1, 0]), peg - knee)
        move(foot, peg)

    def accessor(values, kind):
        data = np.asarray(values, dtype='<f4')
        offset = len(binary)
        binary.extend(data.tobytes())
        doc['bufferViews'].append({'buffer': 0, 'byteOffset': offset, 'byteLength': data.nbytes})
        doc['accessors'].append({'bufferView': len(doc['bufferViews']) - 1, 'componentType': 5126,
                                 'count': 2, 'type': kind})
        return len(doc['accessors']) - 1

    time = accessor([0, 1], 'SCALAR')
    doc['accessors'][time].update(min=[0], max=[1])
    animation = {'name': 'OpenCity_Ride', 'channels': [], 'samplers': []}
    for index in doc['skins'][0]['joints']:
        for key, value, kind in (('translation', translations[index], 'VEC3'), ('rotation', rotations[index].as_quat(), 'VEC4')):
            animation['channels'].append({'sampler': len(animation['samplers']), 'target': {'node': index, 'path': key}})
            animation['samplers'].append({'input': time, 'output': accessor([value, value], kind), 'interpolation': 'LINEAR'})
    doc['animations'].append(animation)
    doc['buffers'][0]['byteLength'] = len(binary)
    write(path, doc, binary)


if __name__ == '__main__':
    fit_player(SCENE / 'player-npc-04.glb')
    for filename, length in [('taildragger.glb', 7), ('passenger_jet.glb', 20), ('private_jet.glb', 11)]:
        fit_plane(SCENE / filename, length)
