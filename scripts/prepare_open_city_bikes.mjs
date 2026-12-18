// Usage: OPEN_CITY_PYTHON=python3 node scripts/prepare_open_city_bikes.mjs <tools-workspace>
// Assembles ready-made sport bikes with existing rider and non-sport bike helpers.
import {createRequire} from 'node:module';
import {mkdtemp, mkdir, rm, unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve, join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';

const workspace = resolve(process.argv[2]);
const load = createRequire(resolve(workspace, 'package.json'));
const getModule = name => import(pathToFileURL(load.resolve(name)).href);
const {NodeIO, getBounds} = await getModule('@gltf-transform/core');
const {ALL_EXTENSIONS} = await getModule('@gltf-transform/extensions');
const {copyToDocument, dedup, prune, unpartition, weld} = await getModule('@gltf-transform/functions');
const root = fileURLToPath(new URL('../', import.meta.url));
const temporary = await mkdtemp(join(tmpdir(), 'wallflash-bikes-'));
try {
  const generate = spawnSync(process.env.OPEN_CITY_PYTHON || 'python3', ['-c',
    'import sys; from pathlib import Path; sys.path.insert(0,sys.argv[1]); from build_open_city_bikes import build; build(Path(sys.argv[2]))',
    resolve(root, 'scripts'), temporary], {stdio: 'inherit', env: {...process.env, PYTHONDONTWRITEBYTECODE: '1'}});
  if (generate.error) throw generate.error;
  if (generate.status !== 0) throw new Error('Python with Pillow is required to prepare bike helpers.');
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(join(temporary, 'bike_helpers.glb'));
  const scene = doc.getRoot().listScenes()[0];
  scene.setName('Open City sport bikes');
  const templates = new Map();
  async function addBike(id, slug, length) {
    if (!templates.has(slug)) {
      const source = await io.read(resolve(root, 'assets/sources/open-city/bikes', slug + '.glb'));
      const map = copyToDocument(doc, source, source.getRoot().listMeshes());
      templates.set(slug, {bounds: getBounds(source.getRoot().listScenes()[0]),
        nodes: source.getRoot().listScenes()[0].listChildren().map(node => ({mesh: map.get(node.getMesh()), matrix: node.getMatrix()}))});
    }
    const template = templates.get(slug), {min, max} = template.bounds;
    const scale = length / (max[2] - min[2]);
    // These source models are Y-up and face +Z. Keep the root free of scale so
    // gameplay can replace its pose while normalization survives on the child.
    const bike = doc.createNode(id);
    const normalized = doc.createNode(id + '_model').setScale([scale, scale, scale])
      .setTranslation([-(min[0] + max[0]) * scale / 2, -min[1] * scale, -(min[2] + max[2]) * scale / 2]);
    for (const node of template.nodes) normalized.addChild(doc.createNode(slug).setMesh(node.mesh).setMatrix(node.matrix));
    bike.addChild(normalized); scene.addChild(bike);
  }
  await addBike('superbike', 'red-sport-bike-motorcycle', 2.15);
  await addBike('apexBike', 'blue-sport-bike-motorcycle', 2.19);
  await addBike('cometBike', 'red-sport-bike-motorcycle', 2.06);
  await addBike('public_apexBike', 'blue-sport-bike-motorcycle', 2.19);
  await addBike('public_cometBike', 'red-sport-bike-motorcycle', 2.06);
  doc.getRoot().setExtras({sportsBikeSource: 'Mint free model library', license: 'CC0-1.0',
    models: ['https://mint.gg/free-3d-models/red-sport-bike-motorcycle', 'https://mint.gg/free-3d-models/blue-sport-bike-motorcycle']});
  await doc.transform(weld(), dedup(), prune(), unpartition());
  const output = resolve(root, 'src/assets/game/open-city/runtime/open-city');
  await mkdir(output, {recursive: true});
  await io.write(join(output, 'player_bikes.glb'), doc);
  // The former procedural sports-bike bundle is no longer a runtime dependency.
  try {await unlink(join(output, 'player_bikes_placeholder.glb'));} catch (error) {if (error.code !== 'ENOENT') throw error;}
  console.log('Prepared red and blue sport bikes for three owned slots and two public bikes.');
} finally {
  await rm(temporary, {recursive: true, force: true});
}
