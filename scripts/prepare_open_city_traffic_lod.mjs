// Usage: node scripts/prepare_open_city_traffic_lod.mjs <glTF Transform tools workspace>
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const load = createRequire(resolve(process.argv[2], 'package.json'));
const getModule = name => import(pathToFileURL(load.resolve(name)).href);
const {NodeIO} = await getModule('@gltf-transform/core');
const {ALL_EXTENSIONS} = await getModule('@gltf-transform/extensions');
const {prune} = await getModule('@gltf-transform/functions');
const {MeshoptSimplifier} = await getModule('meshoptimizer');
await MeshoptSimplifier.ready;

const assets = fileURLToPath(new URL('../src/assets/game/open-city/', import.meta.url));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const document = await io.read(resolve(assets, 'runtime/open-city/car_pack_fleet.glb'));
const root = document.getRoot();
for (const scene of root.listScenes()) {
  for (const node of scene.listChildren()) {
    if (node.getName().startsWith('owned_')) node.dispose();
    else node.setTranslation([0, -120, 0]);
  }
}
await document.transform(prune());
const triangles = () => root.listMeshes().reduce((total, mesh) =>
  total + mesh.listPrimitives().reduce((count, primitive) => count + primitive.getIndices().getCount() / 3, 0), 0);
const original = triangles();
for (const mesh of root.listMeshes()) {
  for (const primitive of mesh.listPrimitives()) {
    const indices = primitive.getIndices();
    const positions = primitive.getAttribute('POSITION').getArray();
    const normals = primitive.getAttribute('NORMAL').getArray();
    const target = Math.max(36, Math.floor(indices.getCount() * 0.30 / 3) * 3);
    if (target >= indices.getCount()) continue;
    const [reduced] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(indices.getArray()),
      positions, 3, normals, 3, [0.05, 0.05, 0.05], null, target, 0.055, ['Permissive']);
    if (!reduced.length || reduced.length >= indices.getCount()) continue;
    const [remap, size] = MeshoptSimplifier.compactMesh(reduced);
    for (const semantic of primitive.listSemantics()) {
      const accessor = primitive.getAttribute(semantic);
      const array = accessor.getArray();
      const width = accessor.getElementSize();
      const packed = new array.constructor(size * width);
      for (let i = 0; i < remap.length; i += 1) {
        if (remap[i] < size) packed.set(array.subarray(i * width, (i + 1) * width), remap[i] * width);
      }
      primitive.setAttribute(semantic, accessor.clone().setArray(packed));
    }
    primitive.setIndices(indices.clone().setArray(size <= 65535 ? Uint16Array.from(reduced) : reduced));
  }
}
await document.transform(prune());
await io.write(resolve(assets, 'scene/traffic_distance.glb'), document);
console.log(`Distant traffic geometry: ${original} → ${triangles()} triangles across the shared meshes.`);
