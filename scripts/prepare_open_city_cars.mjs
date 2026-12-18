// Usage: node scripts/prepare_open_city_cars.mjs <glTF Transform tools workspace>
// Keeps source geometry, texture colours, and materials; bakes layout transforms,
// separates wheel islands, and shares meshes among repeated traffic / garage cars.
import {createRequire} from 'node:module';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const workspace = resolve(process.argv[2]);
const load = createRequire(resolve(workspace, 'package.json'));
const getModule = name => import(pathToFileURL(load.resolve(name)).href);
const {Document, NodeIO} = await getModule('@gltf-transform/core');
const {ALL_EXTENSIONS} = await getModule('@gltf-transform/extensions');
const {copyToDocument, dedup, prune, weld} = await getModule('@gltf-transform/functions');
const rootPath = fileURLToPath(new URL('../', import.meta.url));
const trafficPath = resolve(rootPath, 'src/Games/OpenCity/supercars.json');
const ownedPath = resolve(rootPath, 'src/Games/OpenCity/ownedCars.json');
const traffic = JSON.parse(await readFile(trafficPath, 'utf8'));
const owned = JSON.parse(await readFile(ownedPath, 'utf8'));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const source = await io.read(resolve(rootPath, 'assets/sources/open-city/vehicles/low_poly_cars_part_2.glb'));
const doc = new Document();
for (const extension of source.getRoot().listExtensionsUsed()) doc.createExtension(extension.constructor);
const materials = copyToDocument(doc, source, source.getRoot().listMaterials());
const buffer = doc.createBuffer();
const scene = doc.createScene('Open City car pack');
const templateCache = new Map();
const corners = ['fl', 'fr', 'rl', 'rr'];

function bounds(points) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const point of points) for (let a = 0; a < 3; a++) {
    min[a] = Math.min(min[a], point[a]); max[a] = Math.max(max[a], point[a]);
  }
  return {min, max, size: max.map((v, a) => v - min[a]), center: max.map((v, a) => (v + min[a]) / 2)};
}
function worldPosition(matrix, x, y, z, direction = false) {
  return [0, 1, 2].map(a => matrix[a] * x + matrix[a + 4] * y + matrix[a + 8] * z + (direction ? 0 : matrix[a + 12]));
}
function meshEntries(name) {
  const parent = source.getRoot().listNodes().find(node => node.getName() === name);
  if (!parent) throw new Error(`Missing source car: ${name}`);
  const nodes = [];
  parent.traverse(node => {if (node.getMesh()) nodes.push(node);});
  // These two first variants store the four wheels as siblings of the body.
  const loose = name === 'car_lambo' ? ['wheel', 'wheel.001', 'wheel.002', 'wheel.003'] :
    name === 'car_mustang' ? ['wheel.004', 'wheel.005', 'wheel.006', 'wheel.007'] : [];
  for (const wheel of loose) source.getRoot().listNodes().find(node => node.getName() === wheel)
    .traverse(node => {if (node.getMesh()) nodes.push(node);});
  return nodes.flatMap(node => node.getMesh().listPrimitives().map(primitive => {
    const matrix = node.getWorldMatrix(), positions = primitive.getAttribute('POSITION').getArray();
    const normals = primitive.getAttribute('NORMAL').getArray();
    const points = [], directions = [];
    for (let i = 0; i < positions.length; i += 3) {
      points.push(worldPosition(matrix, ...positions.subarray(i, i + 3)));
      const normal = worldPosition(matrix, ...normals.subarray(i, i + 3), true);
      const length = Math.hypot(...normal);
      directions.push(normal.map(v => v / length));
    }
    return {primitive, points, directions};
  }));
}
function makeTemplate(spec) {
  const key = `${spec.source}/${spec.length}`;
  if (templateCache.has(key)) return templateCache.get(key);
  const entries = meshEntries(spec.source), sourceBounds = bounds(entries.flatMap(entry => entry.points));
  const scale = spec.length / sourceBounds.size[0];
  const points = [], normals = [], uvs = [], triangles = [];
  for (const entry of entries) {
    const offset = points.length, uv = entry.primitive.getAttribute('TEXCOORD_0').getArray();
    for (let i = 0; i < entry.points.length; i++) {
      const [x, y, z] = entry.points[i], [nx, ny, nz] = entry.directions[i];
      // All six source cars face -X. Open City uses +Z with wheel axles on X.
      points.push([(z - sourceBounds.center[2]) * scale, (y - sourceBounds.min[1]) * scale,
        -(x - sourceBounds.center[0]) * scale]);
      normals.push([nz, ny, -nx]); uvs.push([uv[i * 2], uv[i * 2 + 1]]);
    }
    const indices = entry.primitive.getIndices().getArray();
    for (let i = 0; i < indices.length; i += 3) triangles.push({
      ids: [indices[i] + offset, indices[i + 1] + offset, indices[i + 2] + offset],
      material: materials.get(entry.primitive.getMaterial()),
    });
  }
  // Weld positions for connectivity only. UV and normal seams remain in the output.
  const parents = points.map((_, i) => i), positions = new Map();
  function find(i) {while (parents[i] !== i) {parents[i] = parents[parents[i]]; i = parents[i];} return i;}
  function union(a, b) {parents[find(a)] = find(b);}
  for (let i = 0; i < points.length; i++) {
    const key = points[i].map(v => Math.round(v * 100000)).join('/');
    if (positions.has(key)) union(i, positions.get(key)); else positions.set(key, i);
  }
  for (const {ids} of triangles) {union(ids[0], ids[1]); union(ids[0], ids[2]);}
  const islands = new Map();
  for (let i = 0; i < points.length; i++) {
    const id = find(i);
    if (!islands.has(id)) islands.set(id, []);
    islands.get(id).push(points[i]);
  }
  const pieces = [...islands].map(([id, vertices]) => ({id, ...bounds(vertices)}));
  const tyreCandidates = pieces.filter(part => part.size[1] > 0.45 && part.size[1] < 0.95 &&
    Math.abs(part.size[1] - part.size[2]) < 0.07 && part.size[0] > 0.12 && part.size[0] < 0.5 &&
    part.center[1] < 0.7 && Math.abs(part.center[0]) > 0.45).sort((a, b) => b.size[1] - a.size[1]);
  const tyres = [];
  for (const candidate of tyreCandidates) {
    if (!tyres.some(tyre => Math.hypot(...candidate.center.map((v, a) => v - tyre.center[a])) < 0.22)) tyres.push(candidate);
  }
  if (tyres.length !== 4) throw new Error(`${spec.source}: expected four tyre islands, found ${tyres.length}`);
  tyres.sort((a, b) => b.center[2] - a.center[2]);
  // Sort each axle left / right; ties from exporter float noise cannot swap axles.
  const wheels = [...tyres.slice(0, 2).sort((a, b) => a.center[0] - b.center[0]),
    ...tyres.slice(2).sort((a, b) => a.center[0] - b.center[0])];
  const groups = new Map();
  for (const piece of pieces) {
    const wheel = wheels.findIndex(tyre => Math.hypot(piece.center[1] - tyre.center[1], piece.center[2] - tyre.center[2]) < 0.075 &&
      Math.abs(piece.center[0] - tyre.center[0]) < 0.28 && piece.size[1] <= tyre.size[1] + 0.02 && piece.size[2] <= tyre.size[2] + 0.02);
    groups.set(piece.id, wheel + 1); // zero is the static body, 1..4 are spinning wheels.
  }
  const meshes = [];
  for (let group = 0; group < 5; group++) {
    const mesh = doc.createMesh(`${spec.source}/${group}`), selected = new Map();
    for (const triangle of triangles) {
      if (groups.get(find(triangle.ids[0])) !== group) continue;
      if (!selected.has(triangle.material)) selected.set(triangle.material, []);
      selected.get(triangle.material).push(...triangle.ids);
    }
    for (const [material, ids] of selected) {
      const remap = new Map(), p = [], n = [], uv = [], indices = [];
      const pivot = group ? wheels[group - 1].center : [0, 0, 0];
      for (const id of ids) {
        if (!remap.has(id)) {
          remap.set(id, remap.size);
          p.push(...points[id].map((v, a) => v - pivot[a])); n.push(...normals[id]); uv.push(...uvs[id]);
        }
        indices.push(remap.get(id));
      }
      const accessor = (name, type, array) => doc.createAccessor(name, buffer).setType(type).setArray(array);
      mesh.addPrimitive(doc.createPrimitive().setMaterial(material)
        .setAttribute('POSITION', accessor('Position', 'VEC3', Float32Array.from(p)))
        .setAttribute('NORMAL', accessor('Normal', 'VEC3', Float32Array.from(n)))
        .setAttribute('TEXCOORD_0', accessor('UV', 'VEC2', Float32Array.from(uv)))
        .setIndices(accessor('Indices', 'SCALAR', remap.size > 65535 ? Uint32Array.from(indices) : Uint16Array.from(indices))));
    }
    meshes.push(mesh);
  }
  const exhausts = pieces.filter(part => part.center[2] < -spec.length * 0.3 &&
    part.size[1] > 0.055 && part.size[1] < 0.15 && part.size[0] > 0.055 && part.size[0] < 0.15 && part.center[1] < 0.8);
  const exhaustSides = [-1, 1].map(side => exhausts.filter(part => Math.sign(part.center[0]) === side))
    .filter(parts => parts.length).map(parts => parts.reduce((sum, part) => sum + part.center[0], 0) / parts.length);
  const metadata = {width: sourceBounds.size[2] * scale, roof: sourceBounds.size[1] * scale,
    wheelRadius: wheels.reduce((sum, wheel) => sum + wheel.size[1] * 0.5, 0) / 4,
    exhausts: exhaustSides.length ? exhaustSides : [-0.4, 0.4],
    exhaustY: exhausts.length ? exhausts.reduce((sum, part) => sum + part.center[1], 0) / exhausts.length : 0.32};
  for (const key of ['width', 'roof', 'wheelRadius', 'exhaustY']) metadata[key] = +metadata[key].toFixed(4);
  metadata.exhausts = metadata.exhausts.map(v => +v.toFixed(4));
  const result = {meshes, wheels, metadata}; templateCache.set(key, result); return result;
}
function addCar(name, spec) {
  const template = makeTemplate(spec), car = doc.createNode(name);
  car.addChild(doc.createNode(`${name}_body`).setMesh(template.meshes[0]));
  for (let wheel = 0; wheel < 4; wheel++) {
    const turn = doc.createNode(`${name}_${corners[wheel]}_turn`).setTranslation(template.wheels[wheel].center);
    turn.addChild(doc.createNode(`${name}_${corners[wheel]}_spin`).setMesh(template.meshes[wheel + 1]));
    car.addChild(turn);
  }
  scene.addChild(car); Object.assign(spec, template.metadata);
}
for (const spec of traffic) addCar(spec.id, spec);
for (const [id, spec] of Object.entries(owned)) addCar(`owned_${id}`, spec);
doc.getRoot().setExtras({sourceAsset: source.getRoot().getAsset().extras});
await doc.transform(weld(), dedup(), prune());
const output = resolve(rootPath, 'src/assets/game/open-city/runtime/open-city');
await mkdir(output, {recursive: true});
await io.write(resolve(output, 'car_pack_fleet.glb'), doc);
await writeFile(trafficPath, JSON.stringify(traffic, null, 2) + '\n');
await writeFile(ownedPath, JSON.stringify(owned, null, 2) + '\n');
console.log(`Prepared ${traffic.length} traffic cars and ${Object.keys(owned).length} garage cars from ${templateCache.size} pack variants.`);
