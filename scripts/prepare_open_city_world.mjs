// Usage: node scripts/prepare_open_city_world.mjs <tools-workspace> [--ground <ground.glb>]
// Downloads are kept as offline sources; the game loads one combined city_block.glb.
import {createRequire} from 'node:module';
import {readFile, writeFile, mkdir, mkdtemp, rm} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';

const workspace = resolve(process.argv[2]);
const load = createRequire(resolve(workspace, 'package.json'));
const getModule = name => import(pathToFileURL(load.resolve(name)).href);
const {NodeIO, getBounds} = await getModule('@gltf-transform/core');
const {ALL_EXTENSIONS} = await getModule('@gltf-transform/extensions');
const {copyToDocument, dedup, prune, unpartition, weld} = await getModule('@gltf-transform/functions');
const root = fileURLToPath(new URL('../', import.meta.url));
const sourcePath = resolve(root, 'assets/sources/open-city/city/kenney-commercial');
const city = JSON.parse(await readFile(resolve(root, 'src/Games/OpenCity/waterfront.json'), 'utf8'));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const temporary = await mkdtemp(join(tmpdir(), 'wallflash-city-'));
const groundArg = process.argv.indexOf('--ground');
const ground = groundArg >= 0 ? resolve(process.argv[groundArg + 1]) : join(temporary, 'city_ground.glb');

try {
  if (groundArg < 0) {
    // Generates only scenery data; does not build or launch the app.
    const python = process.env.OPEN_CITY_PYTHON || 'python3';
    const generate = spawnSync(python, ['-c',
      'import sys; from pathlib import Path; sys.path.insert(0, sys.argv[1]); from build_open_city_assets import make_city; make_city().write("city_ground", chunk_size=112, output=Path(sys.argv[2]))',
      resolve(root, 'scripts'), temporary], {stdio: 'inherit', env: {...process.env, PYTHONDONTWRITEBYTECODE: '1'}});
    if (generate.error) throw generate.error;
    if (generate.status !== 0) throw new Error('Could not prepare city ground. Python with Pillow is required.');
  }
  const doc = await io.read(ground);
  const scene = doc.getRoot().listScenes()[0];
  scene.setName('Open City — Kenney commercial districts');
  const templates = [];
  const filenames = [...'abcdefghijklmn'].map(letter => `building-${letter}.glb`)
    .concat([...'abcde'].map(letter => `building-skyscraper-${letter}.glb`));
  for (const filename of filenames) {
    const source = await io.read(join(sourcePath, filename));
    for (const extension of source.getRoot().listExtensionsUsed()) doc.createExtension(extension.constructor);
    const nodes = source.getRoot().listScenes()[0].listChildren();
    const map = copyToDocument(doc, source, source.getRoot().listMeshes());
    const {min, max} = getBounds(source.getRoot().listScenes()[0]);
    templates.push({filename, tower: filename.includes('skyscraper'),
      size: max.map((v, a) => v - min[a]), center: [(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2],
      nodes: nodes.map(node => ({mesh: map.get(node.getMesh()), matrix: node.getMatrix()})), uses: 0});
  }
  function facing(lot) {
    let closest = Infinity, yaw = 0;
    for (const x of city.streetsX) {
      if (Math.abs(x - lot.x) < closest) {closest = Math.abs(x - lot.x); yaw = x > lot.x ? Math.PI / 2 : -Math.PI / 2;}
    }
    for (const z of city.streetsZ) {
      if (Math.abs(z - lot.z) < closest) {closest = Math.abs(z - lot.z); yaw = z > lot.z ? 0 : Math.PI;}
    }
    return yaw;
  }
  function scaleFor(lot, template) {
    const quarterTurn = Math.abs(Math.sin(facing(lot))) > 0.5;
    return [(quarterTurn ? lot.depth : lot.width) / template.size[0],
      // Match existing rooftop collision height exactly: lot.height + 0.33.
      (lot.height + 0.15) / template.size[1], (quarterTurn ? lot.width : lot.depth) / template.size[2]];
  }
  function distortion(lot, template) {
    const log = scaleFor(lot, template).map(Math.log), mean = log.reduce((a, b) => a + b) / 3;
    return log.reduce((sum, value) => sum + (value - mean) ** 2, 0);
  }
  const selection = Array(city.buildings.length).fill(null);
  // Give each of the 19 downloaded designs a suitable lot before adding repeats.
  for (const template of templates) {
    let best = -1, score = Infinity;
    for (let index = 0; index < city.buildings.length; index++) {
      const lot = city.buildings[index];
      if (selection[index] || (lot.style === 'glass') !== template.tower) continue;
      const cost = distortion(lot, template);
      if (cost < score) {best = index; score = cost;}
    }
    if (best < 0) throw new Error(`No matching lot for ${template.filename}`);
    selection[best] = template; template.uses++;
  }
  for (let index = 0; index < city.buildings.length; index++) {
    if (selection[index]) continue;
    const lot = city.buildings[index];
    const choices = templates.filter(template => template.tower === (lot.style === 'glass'));
    choices.sort((a, b) => distortion(lot, a) + a.uses * 0.04 - distortion(lot, b) - b.uses * 0.04);
    selection[index] = choices[0]; choices[0].uses++;
  }
  const placements = [];
  for (let index = 0; index < city.buildings.length; index++) {
    const lot = city.buildings[index], template = selection[index], yaw = facing(lot);
    const placed = doc.createNode(`District building ${index + 1}`).setTranslation([lot.x, 0.18, lot.z])
      .setScale(scaleFor(lot, template)).setRotation([0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)]);
    const centered = doc.createNode(`Building ${index + 1} pivot`).setTranslation(template.center.map(v => -v));
    for (const node of template.nodes) centered.addChild(doc.createNode(template.filename).setMesh(node.mesh).setMatrix(node.matrix));
    placed.addChild(centered); scene.addChild(placed);
    placements.push({lot: index, source: template.filename, x: lot.x, z: lot.z, yaw,
      width: lot.width, depth: lot.depth, roofY: lot.height + 0.33});
  }
  doc.getRoot().setExtras({cityBuildings: {creator: 'Kenney', license: 'CC0-1.0',
    source: 'https://kenney.nl/assets/city-kit-commercial', buildings: placements.length, designs: templates.length},
    scenery: 'WallFlash waterfront, streets, galleria, parks, coastline and terrain'});
  // Keep geometry and colour fidelity. Shared meshes/materials allow native instancing.
  await doc.transform(weld(), dedup(), prune(), unpartition());
  const output = resolve(root, 'src/assets/game/open-city/runtime/open-city');
  await mkdir(output, {recursive: true});
  await io.write(join(output, 'city_block.glb'), doc);
  await writeFile(join(sourcePath, 'PLACEMENTS.json'), JSON.stringify(placements, null, 2) + '\n');
  console.log(`Prepared ${placements.length} city buildings from ${templates.length} Kenney GLB designs.`);
} finally {
  await rm(temporary, {recursive: true, force: true});
}
