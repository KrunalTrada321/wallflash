// Usage: node scripts/prepare_open_city_models.mjs <asset workspace>
// The asset workspace contains the source GLBs and the GLTF Transform tools.
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const workspace = resolve(process.argv[2]);
const load = createRequire(resolve(workspace, 'package.json'));
const getModule = name => import(pathToFileURL(load.resolve(name)).href);
const {NodeIO, getBounds} = await getModule('@gltf-transform/core');
const {ALL_EXTENSIONS, KHRMaterialsClearcoat} = await getModule('@gltf-transform/extensions');
const {dedup, prune, simplify, weld} = await getModule('@gltf-transform/functions');
const {MeshoptSimplifier} = await getModule('meshoptimizer');
const {createDecoderModule} = load('draco3dgltf');
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({'draco3d.decoder': await createDecoderModule()});
const output = fileURLToPath(new URL('../src/assets/game/open-city/runtime/open-city/', import.meta.url));
await mkdir(output, {recursive: true});
const characterSources = fileURLToPath(new URL('../assets/sources/open-city/characters/', import.meta.url));
await mkdir(characterSources, {recursive: true});

function wrapScene(document, name) {
  const scene = document.getRoot().listScenes()[0];
  const nodes = scene.listChildren();
  const wrapper = document.createNode(name);
  for (const node of nodes) {
    scene.removeChild(node);
    wrapper.addChild(node);
  }
  scene.addChild(wrapper);
  return wrapper;
}

const car = await io.read(resolve(workspace, 'ferrari-original.glb'));
for (const extension of car.getRoot().listExtensionsUsed()) {
  if (extension.extensionName === 'KHR_draco_mesh_compression') {
    extension.dispose();
  }
}
await MeshoptSimplifier.ready;
await car.transform(
  weld(),
  simplify({simplifier: MeshoptSimplifier, ratio: 0.57, error: 0.002}),
);

function reduceCarPanel(panel) {
  const indices = panel.getIndices();
  const normals = panel.getAttribute('NORMAL');
  if (!normals || indices.getCount() < 1000) return;
  const name = panel.getMaterial().getName();
  const silhouette = name === 'Body_Color' || name === 'Glass_Gray';
  const target = Math.floor(indices.getCount() * (silhouette ? 0.50 : 0.23) / 3) * 3;
  const [reduced] = MeshoptSimplifier.simplifyWithAttributes(
    Uint32Array.from(indices.getArray()), panel.getAttribute('POSITION').getArray(), 3,
    normals.getArray(), 3, [0.2, 0.2, 0.2], null, target, silhouette ? 0.002 : 0.012,
    ['Permissive', 'PreserveFolds'],
  );
  if (!reduced.length || reduced.length >= indices.getCount()) return;

  const [remap, size] = MeshoptSimplifier.compactMesh(reduced);
  for (const semantic of panel.listSemantics()) {
    const accessor = panel.getAttribute(semantic);
    const array = accessor.getArray();
    const width = accessor.getElementSize();
    const packed = new array.constructor(size * width);
    for (let i = 0; i < remap.length; i += 1) {
      if (remap[i] < size) packed.set(array.subarray(i * width, (i + 1) * width), remap[i] * width);
    }
    panel.setAttribute(semantic, accessor.clone().setArray(packed));
  }
  panel.setIndices(indices.clone().setArray(size <= 65535 ? Uint16Array.from(reduced) : reduced));
}

for (const mesh of car.getRoot().listMeshes()) {
  for (const panel of mesh.listPrimitives()) reduceCarPanel(panel);
}
await car.transform(dedup(), prune());
const paint = car.getRoot().listMaterials().find(material => material.getName() === 'Body_Color');
if (!paint) {
  throw new Error('Missing Ferrari paint material');
}
const clearcoat = car.createExtension(KHRMaterialsClearcoat).createClearcoat()
  .setClearcoatFactor(0.54).setClearcoatRoughnessFactor(0.30);
paint.setBaseColorFactor([0.62, 0.013, 0.021, 1])
  .setMetallicFactor(0.28).setRoughnessFactor(0.34).setDoubleSided(false)
  .setExtension('KHR_materials_clearcoat', clearcoat);
for (const material of car.getRoot().listMaterials()) {
  if (material.getName() === 'metal_chrome') {
    material.setMetallicFactor(0.88).setRoughnessFactor(0.24);
  }
  if (material.getName() === 'Taillight_Glass') {
    material.setEmissiveFactor([0.16, 0.004, 0.002]);
  }
  if (material.getName() === 'Glass_Gray') {
    material.setBaseColorFactor([0.025, 0.052, 0.075, 1])
      .setAlphaMode('OPAQUE').setDoubleSided(true).setMetallicFactor(0.43).setRoughnessFactor(0.20);
  }
  if (material.getName() === 'Leather_red') {
    material.setBaseColorFactor([0.34, 0.13, 0.071, 1]).setRoughnessFactor(0.54);
  }
  if (['Interior_dark', 'Interior_light', 'Leather', 'Carpet'].includes(material.getName())) {
    material.setDoubleSided(true);
  }
}
for (const suffix of ['fl', 'fr', 'rl', 'rr']) {
  const wheel = car.getRoot().listNodes().find(node => node.getName() === `wheel_${suffix}`);
  const parent = wheel?.getParentNode();
  if (!wheel || !parent) {
    throw new Error(`Missing Ferrari wheel ${suffix}`);
  }
  const steer = car.createNode(`steer_${suffix}`).setTranslation(wheel.getTranslation());
  const spin = car.createNode(`spin_${suffix}`);
  parent.removeChild(wheel).addChild(steer);
  steer.addChild(spin);
  spin.addChild(wheel.setTranslation([0, 0, 0]));
}
const bounds = getBounds(car.getRoot().listScenes()[0]);
wrapScene(car, 'Ferrari 458 Italia').setRotation([0, 1, 0, 0]).setTranslation([0, -bounds.min[1], 0]);
await io.write(resolve(output, 'car.glb'), car);

function styleHero(character) {
  const root = character.getRoot();
  const buffer = root.listBuffers()[0];
  const mesh = root.listMeshes()[0];
  const jacket = [0.026, 0.045, 0.057];
  const trousers = [0.050, 0.055, 0.051];
  const ribbing = [0.012, 0.020, 0.024];
  for (const primitive of mesh.listPrimitives()) {
    const material = primitive.getMaterial();
    const name = material.getName();
    if (name === 'Pants') material.setBaseColorFactor([...trousers, 1]);
    if (name === 'Socks') material.setBaseColorFactor([...ribbing, 1]);
    if (name !== 'Skin' && name !== 'Shirt') continue;
    const skin = material.getBaseColorFactor().slice(0, 3);
    material.setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(name === 'Shirt' ? 0.61 : 0.76);
    const position = primitive.getAttribute('POSITION').getArray();
    const colors = new Float32Array(position.length);
    for (let i = 0; i < position.length; i += 3) {
      const [x, y, z] = position.subarray(i, i + 3);
      const arm = Math.abs(x);
      let color = skin;
      if (name === 'Shirt') {
        color = y < 2.64 || y > 3.95 ? ribbing : jacket;
        if (z > 0.20 && arm < 0.08 && y > 2.69) color = [0.19, 0.087, 0.046];
      } else if (arm > 0.66 && arm < 1.98 && y > 3.42 && y < 4.10) {
        color = arm > 1.78 ? ribbing : jacket;
      } else if (y > 0.21 && y < 1.76) {
        color = trousers;
      }
      colors.set(color, i);
    }
    primitive.setAttribute('COLOR_0', character.createAccessor(`${name} colors`, buffer).setType('VEC3').setArray(colors));
  }

  const gold = character.createMaterial('Brushed gold').setBaseColorFactor([0.82, 0.55, 0.22, 1])
    .setMetallicFactor(0.73).setRoughnessFactor(0.3).setDoubleSided(true);
  const lenses = character.createMaterial('Smoked lenses').setBaseColorFactor([0.023, 0.043, 0.053, 1])
    .setMetallicFactor(0.24).setRoughnessFactor(0.19).setDoubleSided(true);

  function detail(name, bone, parts) {
    const model = character.createMesh(name);
    for (const {material, points, indices} of parts) {
      const normals = Float32Array.from(points, (_, i) => i % 3 === 2 ? 1 : 0);
      const geometry = character.createPrimitive().setMaterial(material)
        .setAttribute('POSITION', character.createAccessor(`${name} vertices`, buffer).setType('VEC3').setArray(Float32Array.from(points)))
        .setAttribute('NORMAL', character.createAccessor(`${name} normals`, buffer).setType('VEC3').setArray(normals))
        .setIndices(character.createAccessor(`${name} faces`, buffer).setType('SCALAR').setArray(Uint16Array.from(indices)));
      model.addPrimitive(geometry);
    }
    root.listNodes().find(node => node.getName() === bone).addChild(character.createNode(name).setMesh(model));
  }

  detail('Sunglasses', 'Head', [
    {material: lenses, points: [
      -0.213, 0.260, 0.303, -0.048, 0.251, 0.372, -0.064, 0.151, 0.360, -0.187, 0.151, 0.304,
      0.213, 0.260, 0.303, 0.048, 0.251, 0.372, 0.064, 0.151, 0.360, 0.187, 0.151, 0.304,
    ], indices: [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]},
    {material: gold, points: [-0.057, 0.247, 0.374, 0.057, 0.247, 0.374, 0.055, 0.224, 0.376, -0.055, 0.224, 0.376],
      indices: [0, 1, 2, 0, 2, 3]},
  ]);

  const chain = {material: gold, points: [], indices: []};
  const links = 14;
  for (let i = 0; i <= links; i += 1) {
    const offset = i / links * 2 - 1;
    const x = offset * 0.22;
    const y = 0.62 + offset * offset * 0.18;
    const z = 0.423 - offset * offset * 0.15;
    chain.points.push(x, y - 0.014, z, x, y + 0.014, z);
    if (i < links) chain.indices.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  detail('Gold curb chain', 'Torso', [chain]);

  const idle = root.listAnimations().find(animation => animation.getName().endsWith('_Idle'));
  for (const [clip, restWeight] of [['Walk', 0.22], ['Run', 0.12]]) {
    const animation = root.listAnimations().find(item => item.getName().endsWith(`_${clip}`));
    for (const channel of animation.listChannels()) {
      const joint = channel.getTargetNode();
      if (channel.getTargetPath() !== 'rotation' || !/^(UpperArm|LowerArm|Shoulder)\./.test(joint.getName())) continue;
      const rest = idle.listChannels().find(item => item.getTargetNode() === joint && item.getTargetPath() === 'rotation');
      if (!rest) continue;
      const neutral = rest.getSampler().getOutput().getElement(0, []);
      const sampler = channel.getSampler();
      const keyframes = sampler.getOutput().clone();
      sampler.setOutput(keyframes);
      for (let i = 0; i < keyframes.getCount(); i += 1) {
        const rotation = keyframes.getElement(i, []);
        const dot = rotation.reduce((sum, value, axis) => sum + value * neutral[axis], 0);
        const blended = rotation.map((value, axis) => (1 - restWeight) * value + Math.sign(dot || 1) * restWeight * neutral[axis]);
        const length = Math.hypot(...blended);
        keyframes.setElement(i, blended.map(value => value / length));
      }
    }
  }
}

for (const [source, target, height] of [
  ['male.glb', 'courier.glb', 1.84],
  ['female.glb', 'runner.glb', 1.76],
  ['male.glb', 'hero.glb', 1.87],
]) {
  const character = await io.read(resolve(workspace, source));
  for (const animation of character.getRoot().listAnimations()) {
    const locomotion = /_(Idle|Walk|Run)$/.test(animation.getName());
    const playerAction = target === 'hero.glb' && /_(Jump|Punch)$/.test(animation.getName());
    if (!locomotion && !playerAction) {
      animation.dispose();
    }
  }
  const scene = character.getRoot().listScenes()[0];
  const {min, max} = getBounds(scene);
  const scale = height / (max[1] - min[1]);
  if (!Number.isFinite(scale) || scale <= 0) {
    throw new Error(`Invalid bounds in ${source}`);
  }
  wrapScene(character, 'Ground alignment').setScale([scale, scale, scale])
    .setTranslation([-(min[0] + max[0]) * scale / 2, -min[1] * scale, -(min[2] + max[2]) * scale / 2]);
  if (target === 'hero.glb') styleHero(character);
  await character.transform(prune());
  await io.write(resolve(characterSources, target), character);
  console.log(source, 'bounds', min, max, 'scale', scale);
}
