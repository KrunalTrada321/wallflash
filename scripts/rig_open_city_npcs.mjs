// Usage: node scripts/rig_open_city_npcs.mjs <asset workspace>
// The workspace uses the glTF Transform and Meshoptimizer dependencies from model preparation.
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const workspace = resolve(process.argv[2]);
const load = createRequire(resolve(workspace, 'package.json'));
const getModule = name => import(pathToFileURL(load.resolve(name)).href);
const {NodeIO} = await getModule('@gltf-transform/core');
const {prune, simplify, weld} = await getModule('@gltf-transform/functions');
const {MeshoptSimplifier} = await getModule('meshoptimizer');
const sharp = load('sharp');
await MeshoptSimplifier.ready;

const io = new NodeIO();
const asset = fileURLToPath(new URL('../src/assets/category/20_npc_characters_pack_-_lowpoly.glb', import.meta.url));
const openCity = fileURLToPath(new URL('../src/assets/game/open-city/', import.meta.url));
const source = await io.read(asset);
const sourceMeshes = source.getRoot().listMeshes();
const output = resolve(openCity, 'scene');
await mkdir(output, {recursive: true});

// Position the supplied Z-up meshes in the existing Open City skeleton's bind space.
function align(geometry, reference) {
  const minimum = geometry.getMin([0, 0, 0]);
  const maximum = geometry.getMax([0, 0, 0]);
  const scale = (reference.top - reference.floor) / (maximum[2] - minimum[2]);
  const width = (maximum[0] - minimum[0]) * 0.5;
  const center = (maximum[0] + minimum[0]) * 0.5;
  const armWidthScale = (reference.reach - 0.6) / (width * scale - 0.6);
  const positions = geometry.getArray();
  const armHeights = [];
  for (let i = 0; i < positions.length; i += 3) {
    if (Math.abs(positions[i] - center) > width * 0.64) armHeights.push(positions[i + 2]);
  }
  armHeights.sort((a, b) => a - b);
  const armHeight = armHeights[Math.floor(armHeights.length / 2)];
  const armShift = reference.armHeight - (armHeight - minimum[2]) * scale - reference.floor;
  const values = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const x = (positions[i] - center) * scale;
    const arm = Math.max(0, Math.abs(x) - 0.6);
    values[i] = x + Math.sign(x) * arm * (armWidthScale - 1);
    values[i + 1] = reference.floor + (positions[i + 2] - minimum[2]) * scale + armShift * Math.min(1, arm / 0.65);
    values[i + 2] = -positions[i + 1] * scale - 0.04;
  }
  return values;
}

function donorSamples(mesh) {
  const samples = [];
  const add = (position, joints, weights, indices) => {
    const center = [0, 0, 0];
    const influences = new Map();
    for (const index of indices) {
      for (let axis = 0; axis < 3; axis++) center[axis] += position[index * 3 + axis] / indices.length;
      for (let slot = 0; slot < 4; slot++) {
        const weight = weights[index * 4 + slot];
        if (weight === 0) continue;
        const joint = joints[index * 4 + slot];
        influences.set(joint, (influences.get(joint) ?? 0) + weight / indices.length);
      }
    }
    samples.push({center, influences});
  };
  for (const primitive of mesh.listPrimitives()) {
    const position = primitive.getAttribute('POSITION').getArray();
    const joints = primitive.getAttribute('JOINTS_0').getArray();
    const weights = primitive.getAttribute('WEIGHTS_0').getArray();
    const indices = primitive.getIndices().getArray();
    for (let i = 0; i < position.length / 3; i++) add(position, joints, weights, [i]);
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      add(position, joints, weights, [a, b]);
      add(position, joints, weights, [b, c]);
      add(position, joints, weights, [c, a]);
      add(position, joints, weights, [a, b, c]);
    }
  }
  return samples;
}

function transferSkin(positions, samples) {
  const joints = new Uint8Array(positions.length / 3 * 4);
  const weights = new Float32Array(joints.length);
  // Unique position keys keep coincident UV seams on the same pose.
  const cache = new Map();
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    const key = `${x.toFixed(5)}/${y.toFixed(5)}/${z.toFixed(5)}`;
    let influences = cache.get(key);
    if (!influences) {
      const nearest = [];
      for (const sample of samples) {
        const [sx, sy, sz] = sample.center;
        if ((y < 2.05 || Math.abs(x) > 0.65) && x * sx < 0) continue;
        const distance = (x - sx) ** 2 + (y - sy) ** 2 + (z - sz) ** 2;
        if (nearest.length === 5 && distance >= nearest[4].distance) continue;
        let index = nearest.length;
        while (index > 0 && nearest[index - 1].distance > distance) index--;
        nearest.splice(index, 0, {distance, sample});
        if (nearest.length > 5) nearest.pop();
      }
      const combined = new Map();
      for (const {distance, sample} of nearest) {
        const strength = 1 / (0.003 + distance) ** 1.5;
        for (const [joint, weight] of sample.influences) {
          combined.set(joint, (combined.get(joint) ?? 0) + weight * strength);
        }
      }
      influences = [...combined].sort((a, b) => b[1] - a[1]).slice(0, 4);
      if (influences.length === 0) throw new Error('No usable donor skin weights');
      cache.set(key, influences);
    }
    const total = influences.reduce((sum, [, weight]) => sum + weight, 0);
    influences.forEach(([joint, weight], slot) => {
      const index = i / 3 * 4 + slot;
      joints[index] = joint;
      weights[index] = weight / total;
    });
  }
  return {joints, weights};
}

function splitOutfit(indices, positions) {
  const groups = [[], [], []];
  for (let i = 0; i < indices.length; i += 3) {
    const face = [indices[i], indices[i + 1], indices[i + 2]];
    const x = Math.abs(face.reduce((sum, index) => sum + positions[index * 3], 0) / 3);
    const y = face.reduce((sum, index) => sum + positions[index * 3 + 1], 0) / 3;
    const part = y > 2.42 && y < 4.13 && x < 2.04 ? 1 : y >= 0.38 && y <= 2.42 ? 2 : 0;
    groups[part].push(...face);
  }
  return groups;
}

const characters = [
  {number: 4, donor: 'hero', name: 'player-npc-04', top: 4.845, floor: 0, reach: 2.59, armHeight: 3.80, ratio: 0.63, size: 1024},
  {number: 1, donor: 'courier', name: 'pedestrian-npc-01', top: 4.845, floor: 0, reach: 2.59, armHeight: 3.80, ratio: 0.53, size: 512},
  {number: 7, donor: 'runner', name: 'pedestrian-npc-07', top: 4.635, floor: -0.018, reach: 2.51, armHeight: 3.64, ratio: 0.42, size: 512},
];

for (const character of characters) {
  const doc = await io.read(resolve(openCity, 'runtime/open-city', character.donor + '.glb'));
  const root = doc.getRoot();
  const body = root.listNodes().find(node => node.getSkin() && node.getMesh());
  const donor = body.getMesh();
  const buffer = root.listBuffers()[0];
  const model = sourceMeshes[character.number - 1].listPrimitives()[0];
  const positions = align(model.getAttribute('POSITION'), character);
  const normals = model.getAttribute('NORMAL').getArray().map((_, i, values) => {
    if (i % 3 === 1) return values[i + 1];
    if (i % 3 === 2) return -values[i - 1];
    return values[i];
  });
  const {joints, weights} = transferSkin(positions, donorSamples(donor));
  const inputTexture = model.getMaterial().getBaseColorTexture().getImage();
  const jpeg = await sharp(inputTexture).resize({width: character.size, height: character.size, fit: 'inside'})
    .jpeg({quality: 88, mozjpeg: true}).toBuffer();
  const texture = doc.createTexture('NPC ' + character.number + ' color').setImage(jpeg).setMimeType('image/jpeg');
  const mesh = doc.createMesh('NPC ' + character.number);
  const attrs = {
    POSITION: ['VEC3', positions], NORMAL: ['VEC3', normals],
    TEXCOORD_0: ['VEC2', model.getAttribute('TEXCOORD_0').getArray()],
    JOINTS_0: ['VEC4', joints], WEIGHTS_0: ['VEC4', weights],
  };
  const accessors = Object.fromEntries(Object.entries(attrs).map(([key, [type, values]]) =>
    [key, doc.createAccessor(key, buffer).setType(type).setArray(values)]));
  const indices = model.getIndices().getArray();
  const player = character.donor === 'hero';
  const groups = player ? splitOutfit(indices, positions) : [indices];
  groups.forEach((faces, i) => {
    const material = doc.createMaterial(['Character', 'Shirt', 'Pants'][i]).setBaseColorTexture(texture)
      .setMetallicFactor(0).setRoughnessFactor(0.84);
    const primitive = doc.createPrimitive().setMaterial(material).setIndices(
      doc.createAccessor('Indices', buffer).setType('SCALAR').setArray(Uint16Array.from(faces)));
    for (const [key, accessor] of Object.entries(accessors)) primitive.setAttribute(key, accessor);
    mesh.addPrimitive(primitive);
  });
  body.setMesh(mesh);
  donor.dispose();
  if (player) {
    // NPC 04's face sits higher and farther forward than the donor's.
    root.listNodes().find(node => node.getName() === 'Sunglasses')?.setTranslation([0, 0.06, 0.14]);
  }
  root.setExtras({...root.getExtras(), npcPack: source.getRoot().getAsset().extras});
  await doc.transform(weld(), simplify({simplifier: MeshoptSimplifier, ratio: character.ratio, error: 0.008}), prune({keepLeaves: true}));
  const triangles = mesh.listPrimitives().reduce((count, primitive) => count + primitive.getIndices().getCount() / 3, 0);
  console.log(`${character.name}: ${triangles} triangles, ${root.listAnimations().length} clips`);
  await io.write(resolve(output, character.name + '.glb'), doc);
}
