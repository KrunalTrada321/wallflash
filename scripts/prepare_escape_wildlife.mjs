import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const [tools, downloads] = process.argv.slice(2);
if (!tools || !downloads) throw new Error('Usage: node scripts/prepare_escape_wildlife.mjs <jungle-tools> <download-directory>');
const load = createRequire(resolve(tools, 'node_modules', 'wallflash-tools.cjs'));
const {NodeIO, getBounds} = load('@gltf-transform/core');
const {ALL_EXTENSIONS} = load('@gltf-transform/extensions');
const {MeshoptDecoder} = load('meshoptimizer');
const {pack} = await import(pathToFileURL(resolve(tools, 'node_modules/gltfpack/library.js')));
const output = fileURLToPath(new URL('../src/assets/game/escape-to-jungle/', import.meta.url));
const resize = fileURLToPath(new URL('./prepare_jungle_run_texture.py', import.meta.url));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder': MeshoptDecoder});
await MeshoptDecoder.ready;
for (const [name, ratio] of [['boar', 1], ['kingfisher', .19], ['monkey', .23]]) {
  const raw = resolve(downloads, name + '.glb');
  const temp = resolve(downloads, name + '-resized.glb');
  const dest = resolve(output, name + '.glb');
  const doc = await io.read(raw);
  for (const texture of doc.getRoot().listTextures()) {
    const bytes = execFileSync(process.env.OPEN_CITY_PYTHON || 'python', [resize, '512'],
      {input: texture.getImage(), maxBuffer: 8 * 1024 * 1024});
    texture.setImage(bytes).setMimeType(bytes[0] === 0x89 ? 'image/png' : 'image/jpeg');
  }
  await io.write(temp, doc);
  const simplify = ratio < 1 ? ['-si', String(ratio), '-sp', '-sa'] : [];
  await pack(['-i', temp, '-o', dest, '-c', '-ce', 'ext', '-kn', '-ac', '-af', '0', ...simplify],
    {read: readFileSync, write: writeFileSync});
  const decoded = await io.read(dest);
  const root = decoded.getRoot();
  const bounds = getBounds(root.listScenes()[0]);
  const triangles = root.listMeshes().flatMap(mesh => mesh.listPrimitives())
    .reduce((n, primitive) => n + (primitive.getIndices()?.getCount() ?? primitive.getAttribute('POSITION').getCount()) / 3, 0);
  console.log(name, {triangles, bounds, textures: root.listTextures().length,
    animations: root.listAnimations().map(animation => animation.getName())});
}
