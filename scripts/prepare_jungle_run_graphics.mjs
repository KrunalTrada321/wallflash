import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {readFileSync, writeFileSync} from 'node:fs';
import {copyFile, mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join as pathJoin, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const [tools, cache, scope] = process.argv.slice(2);
if (!tools || !cache || (scope && !['--environment-only', '--ranger-only'].includes(scope))) {
  throw new Error('Usage: node scripts/prepare_jungle_run_graphics.mjs <tools-directory> <source-cache> [--environment-only | --ranger-only]');
}
const local = createRequire(resolve(tools, 'node_modules', 'wallflash-tools.cjs'));
const {Document, NodeIO, getBounds} = local('@gltf-transform/core');
const {ALL_EXTENSIONS, KHRMaterialsUnlit, KHRTextureTransform} = local('@gltf-transform/extensions');
const {dedup, flatten, join, mergeDocuments, prune, unpartition, weld} = local('@gltf-transform/functions');
const imageTool = fileURLToPath(new URL('./prepare_jungle_run_texture.py', import.meta.url));
const {pack: meshPack} = await import(pathToFileURL(resolve(tools, 'node_modules/gltfpack/library.js')));
const assets = fileURLToPath(new URL('../src/assets/game/jungle-run/', import.meta.url));
const temporary = await mkdtemp(pathJoin(tmpdir(), 'wallflash-jungle-art-'));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const results = [];

const sourceRatios = {
  modular_wooden_pier: .45,
  'stone-archway': .30,
  'jungle-temple-ruins': .23,
  fern_02: .65,
  rock_moss_set_01: .15,
  dead_tree_trunk_02: .035,
  wooden_crate_01: .32,
  tree_stump_01: .052,
  rock_face_02: .072,
  shrub_02: .42,
  shrub_03: .35,
  'rocky-waterfall': .33,
};

const placements = {
  trees: [
    [0, -8.55, 1.9, 10.7, .17],
    [1, 8.7, 5.6, 10.6, -.21],
    [1, -12.4, 9.9, 12.25, .11],
    [0, 13.5, 11.7, 11.45, -.29],
    [0, -9.1, 17.4, 10.4, .33],
    [1, 10.6, 21.8, 12.0, -.16],
  ],
  rocks: [[-4.8,-2.35,6.1,.98], [4.6,-2.65,2.2,1.26], [-4.8,-2.65,19.1,1.3],
    [5.1,-2.27,15.9,1.39], [-8.5,-2.6,12,1.7], [10.9,-2.42,19,1.54]],
  ferns: [[-3.1,-.82,1.5,1.08], [3.28,-.91,3.4,1.34], [-4.1,-1.28,4.3,1.69],
    [4.45,-1.22,8.7,1.50], [-3.42,-.83,10.9,1.35], [3.8,-1.14,12.5,1.08],
    [-5.2,-1.32,15.1,1.71], [3.42,-.86,16.6,1.46], [-4.28,-1.1,20.3,1.75],
    [3.48,-.85,23.0,1.18], [-3.38,-.88,24.5,1.18], [6.7,-1.48,24.8,1.64],
    [5.9,0,.8,1.85], [-5.35,0,2.64,1.7], [4.65,0,5.1,2.0], [-4.8,0,5.9,1.5],
    [7.1,0,6.9,1.75], [-6.05,0,8.2,2], [4.09,0,10.3,1.65], [-4.7,0,12.0,1.79],
    [5.1,0,14.7,2.14], [-6.8,0,17.8,1.46], [5.4,0,18.6,1.8], [-4.41,0,21.53,1.6],
    [4.2,0,22.28,1.35], [-7.1,0,24.41,2.2]],
};

const yaw = (angle) => [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)];
const pack = (...args) => meshPack(args, {read: readFileSync, write: writeFileSync});
const documents = new Map();
const mintSources = new Set(['stone-archway', 'jungle-temple-ruins', 'rocky-waterfall']);

function imageBytes(input, max, mix = []) {
  return execFileSync('python', [imageTool, String(max), ...mix.map(String)],
    {input, maxBuffer: 16 * 1024 * 1024});
}

function optimizeTextures(document, max = 768) {
  for (const texture of document.getRoot().listTextures()) {
    const image = texture.getImage();
    if (!image) continue;
    const name = texture.getName().toLowerCase();
    const size = /arm|rough|occlusion|metal/.test(name) ? Math.min(384, max) :
      /nor|alpha|leav/.test(name) ? Math.min(512, max) : max;
    const output = imageBytes(image,size);
    texture.setImage(output).setMimeType(output[0] === 137 ? 'image/png' : 'image/jpeg');
  }
}

async function source(name) {
  if (documents.has(name)) return documents.get(name);
  const reduced = pathJoin(temporary, name + '-source.glb');
  const input = mintSources.has(name) ? resolve(cache, name + '.glb') : resolve(cache, name, name + '.gltf');
  await pack('-i', input, '-o', reduced,
    '-noq', '-kn', '-si', String(sourceRatios[name]), '-sp', '-sa');
  const document = await io.read(reduced);
  for (const material of document.getRoot().listMaterials()) {
    if (material.getAlphaMode() === 'BLEND') material.setAlphaMode('MASK').setAlphaCutoff(.42).setDoubleSided(true);
    if (name === 'modular_wooden_pier') material.setBaseColorFactor([.95,.84,.69,1]);
    if (name === 'stone-archway') material.setBaseColorFactor([.61,.63,.54,1]);
    if (name === 'rocky-waterfall') material.setBaseColorFactor([.67,.59,.63,1]);
  }
  documents.set(name, document);
  return document;
}

class SceneKit {
  constructor(name) {
    this.document = new Document();
    this.document.createBuffer();
    this.scene = this.document.createScene(name);
    this.sources = new Map();
    this.sourceNodes = [];
  }

  async load(name) {
    if (this.sources.has(name)) return this.sources.get(name);
    const original = await source(name);
    const map = mergeDocuments(this.document, original);
    for (const scene of original.getRoot().listScenes()) map.get(scene).dispose();
    const nodes = original.getRoot().listNodes().filter(node => node.getMesh()).map(node => {
      const copy = map.get(node);
      const matrix = node.getWorldMatrix();
      const bounds = getBounds(node);
      this.sourceNodes.push(copy);
      return {name: node.getName(), mesh: copy.getMesh(), matrix, bounds};
    });
    this.sources.set(name, nodes);
    return nodes;
  }

  place(nodes, x, y, z, size, turn = 0) {
    const low = [0, 1, 2].map(i => Math.min(...nodes.map(node => node.bounds.min[i])));
    const high = [0, 1, 2].map(i => Math.max(...nodes.map(node => node.bounds.max[i])));
    const scale = typeof size === 'number' ? [size, size, size] : size.map((value, i) => value / Math.max(.001, high[i] - low[i]));
    const group = this.document.createNode().setTranslation([x, y, z]).setScale(scale).setRotation(yaw(turn));
    this.scene.addChild(group);
    const aligned = this.document.createNode().setTranslation([-(low[0] + high[0]) / 2, -low[1], -(low[2] + high[2]) / 2]);
    group.addChild(aligned);
    for (const part of nodes) aligned.addChild(this.document.createNode().setMesh(part.mesh).setMatrix(part.matrix));
  }

  texture(name, path) {
    return this.document.createTexture(name).setImage(path).setMimeType('image/jpeg');
  }

  async material(name, texture, tint = [1, 1, 1, 1]) {
    const maps = await readdir(resolve(cache, texture));
    const get = async prefix => {
      const file = maps.find(file => file.startsWith(prefix));
      return file ? this.texture(texture + '-' + prefix, await readFile(resolve(cache, texture, file))) : null;
    };
    const [base, normal, arm] = await Promise.all([get('diff'), get('nor_gl'), get('arm')]);
    return this.document.createMaterial(name).setBaseColorFactor(tint).setBaseColorTexture(base)
      .setNormalTexture(normal).setNormalScale(.55).setOcclusionTexture(arm).setMetallicRoughnessTexture(arm)
      .setMetallicFactor(0).setRoughnessFactor(.95);
  }

  box(material, [x, y, z], [ww, hh, dd], tile = .55) {
    const w = ww / 2, h = hh / 2, d = dd / 2;
    const points = [[-w,-h,-d],[w,-h,-d],[w,h,-d],[-w,h,-d],[-w,-h,d],[w,-h,d],[w,h,d],[-w,h,d]];
    const faces = [
      [[1,0,3,2],[0,0,-1],ww,hh], [[4,5,6,7],[0,0,1],ww,hh],
      [[0,4,7,3],[-1,0,0],dd,hh], [[5,1,2,6],[1,0,0],dd,hh],
      [[3,7,6,2],[0,1,0],dd,ww], [[0,1,5,4],[0,-1,0],ww,dd],
    ];
    const positions = [], normals = [], uv = [], indices = [], tangents = [];
    for (const [corner, normal, us, vs] of faces) {
      const offset = positions.length / 3;
      indices.push(offset, offset+1, offset+2, offset, offset+2, offset+3);
      const axis = points[corner[1]].map((component, i) => (component - points[corner[0]][i]) / us);
      for (const i of corner) {
        positions.push(points[i][0] + x, points[i][1] + y, points[i][2] + z);
        normals.push(...normal);
        tangents.push(...axis, 1);
      }
      uv.push(0, 0, us * tile, 0, us * tile, vs * tile, 0, vs * tile);
    }
    const buffer = this.document.getRoot().listBuffers()[0];
    const attr = (name, type, values) => this.document.createAccessor(name).setType(type).setArray(new Float32Array(values)).setBuffer(buffer);
    const primitive = this.document.createPrimitive().setMaterial(material)
      .setAttribute('POSITION', attr('positions', 'VEC3', positions)).setAttribute('NORMAL', attr('normals','VEC3',normals))
      .setAttribute('TANGENT', attr('tangents','VEC4',tangents)).setAttribute('TEXCOORD_0', attr('uv','VEC2',uv))
      .setIndices(this.document.createAccessor('indices').setType('SCALAR').setArray(new Uint16Array(indices)).setBuffer(buffer));
    this.scene.addChild(this.document.createNode().setMesh(this.document.createMesh().addPrimitive(primitive)));
  }

  surface(name, material, x0, x1, z0, z1, cellsX, cellsZ, getHeight, uvScale) {
    const positions = [], normals = [], uv = [], indices = [];
    for (let j = 0; j <= cellsZ; j++) {
      const z = z0 + (z1 - z0) * j / cellsZ;
      for (let i = 0; i <= cellsX; i++) {
        const x = x0 + (x1 - x0) * i / cellsX;
        const dx = (getHeight(x + .045, z) - getHeight(x - .045, z)) / .09;
        const dz = (getHeight(x, z + .045) - getHeight(x, z - .045)) / .09;
        const scale = 1 / Math.hypot(dx, 1, dz);
        positions.push(x, getHeight(x, z), z);
        normals.push(-dx * scale, scale, -dz * scale);
        uv.push(x * uvScale, z * uvScale);
        if (i < cellsX && j < cellsZ) {
          const a = j * (cellsX + 1) + i;
          const b = a + cellsX + 1;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    const doc = this.document;
    const buffer = doc.getRoot().listBuffers()[0];
    const attr = (type, values) => doc.createAccessor().setType(type).setArray(new Float32Array(values)).setBuffer(buffer);
    const primitive = doc.createPrimitive().setMaterial(material)
      .setAttribute('POSITION', attr('VEC3', positions)).setAttribute('NORMAL', attr('VEC3', normals))
      .setAttribute('TEXCOORD_0', attr('VEC2', uv))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(indices)).setBuffer(buffer));
    this.scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive)));
  }

  foliageCard(material, ratio, x, y, z, height, facing) {
    const laneClearance = 3.35;
    const half = Math.min(ratio * height / 2, (Math.abs(x) - laneClearance) / Math.cos(facing));
    const doc = this.document;
    const buffer = doc.getRoot().listBuffers()[0];
    const attr = (type, values) => doc.createAccessor().setType(type).setArray(new Float32Array(values)).setBuffer(buffer);
    const mesh = doc.createMesh().addPrimitive(doc.createPrimitive().setMaterial(material)
      .setAttribute('POSITION', attr('VEC3', [-half,0,0, half,0,0, -half,height,0, half,height,0]))
      .setAttribute('NORMAL', attr('VEC3', [0,0,-1, 0,0,-1, 0,0,-1, 0,0,-1]))
      .setAttribute('TEXCOORD_0', attr('VEC2', [0,1, 1,1, 0,0, 1,0]))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array([0,2,1, 2,3,1])).setBuffer(buffer)));
    this.scene.addChild(doc.createNode().setMesh(mesh).setTranslation([x,y,z]).setRotation(yaw(facing)));
  }

  async finish(name, ratio = 1, textureSize = 768) {
    for (const node of this.sourceNodes) node.dispose();
    await this.document.transform(flatten(), join({keepNamed: false}), weld(), dedup(), unpartition(), prune());
    optimizeTextures(this.document, textureSize);
    await finish(this.document, name, ratio);
  }
}

async function finish(document, name, ratio = 1) {
  const raw = pathJoin(temporary, name + '-raw.glb');
  const output = pathJoin(temporary, name + '.glb');
  await io.write(raw, document);
  const simplify = ratio < 1 ? ['-si', String(ratio), '-sp', '-sa'] : [];
  await pack('-i', raw, '-o', output, '-c', '-ce', 'ext', '-kn', '-ac', '-af', '0', ...simplify);
  let data = await readFile(output);
  const jsonLength = data.readUInt32LE(12);
  const glb = JSON.parse(data.subarray(20, 20 + jsonLength).toString());
  const corrected = glb.nodes.filter(node => node.rotation && Math.abs(Math.hypot(...node.rotation) - 1) > 1e-6);
  if (corrected.length) {
    // Packing can emit a non-unit rotation after decomposing an imported transform.
    for (const node of corrected) {
      const length = Math.hypot(...node.rotation);
      if (!Number.isFinite(length) || length === 0) throw new Error('Invalid packed rotation in ' + name);
      node.rotation = node.rotation.map(component => component / length);
    }
    const description = Buffer.from(JSON.stringify(glb));
    const alignedLength = (description.length + 3) & ~3;
    const header = Buffer.from(data.subarray(0,20));
    const binary = data.subarray(20 + jsonLength);
    header.writeUInt32LE(20 + alignedLength + binary.length, 8);
    header.writeUInt32LE(alignedLength, 12);
    data = Buffer.concat([header, description, Buffer.alloc(alignedLength - description.length, 0x20), binary]);
    await writeFile(output, data);
  }
  const primitives = glb.meshes.flatMap(mesh => mesh.primitives);
  const triangles = primitives.reduce((sum, primitive) => sum + glb.accessors[primitive.indices].count / 3, 0);
  results.push({file: name + '.glb', bytes: data.length, triangles, primitives: primitives.length});
  console.log(results.at(-1));
}

async function forest(far = false) {
  const kit = new SceneKit('Rainforest banks');
  const rock = await kit.load('rock_moss_set_01');
  const fern = await kit.load('fern_02');
  const stump = await kit.load('tree_stump_01');
  const cliff = await kit.load('rock_face_02');
  const shrubs = [...await kit.load('shrub_02'), ...await kit.load('shrub_03')];
  const height = (x, z) => {
    const bank = Math.min(1, Math.max(0, (Math.abs(x) - 3.6) / 5.35));
    const swell = Math.sin(Math.PI * z / 26) ** 2;
    return -3.67 + 3.34 * (1 - (1 - bank) ** 2.8) + swell * bank * (.31 * Math.cos(x * .49 + z * .42));
  };
  const unlit = kit.document.createExtension(KHRMaterialsUnlit);
  const trees = await Promise.all(['island_tree_01','island_tree_02'].map(async name => {
    const photo = await readFile(resolve(cache, name + '-card.png'));
    const texture = kit.document.createTexture(name).setImage(photo).setMimeType('image/png');
    const material = kit.document.createMaterial(name).setBaseColorTexture(texture).setDoubleSided(true)
      .setAlphaMode('MASK').setAlphaCutoff(.44).setBaseColorFactor([.77,.83,.68,1]).setExtension('KHR_materials_unlit', unlit.createUnlit());
    return {material, ratio: photo.readUInt32BE(16) / photo.readUInt32BE(20)};
  }));
  for (const [species, x, z, treeHeight, facing] of placements.trees) {
    const {material, ratio} = trees[species];
    kit.foliageCard(material, ratio, x, height(x,z)-.22, z, treeHeight, facing);
  }
  for (const [i, [x,,z,scale]] of placements.rocks.entries()) kit.place([rock[i % rock.length]], x,height(x,z)-.35,z,scale*1.16,i*.61);
  for (const [i, [x,,z,scale]] of placements.ferns.entries()) {
    const sideX = Math.sign(x) * Math.max(4.0, Math.abs(x));
    kit.place([fern[i % fern.length]], sideX,height(sideX,z)-.04,z,scale*1.42,i*1.32);
  }
  for (let i = 0; i < 19; i++) {
    const x = (i % 2 ? 1 : -1) * (4.94 + ((i * 13) % 11) * .41);
    const z = .85 + i * 1.32;
    kit.place([shrubs[i % shrubs.length]], x,height(x,z)-.06,z,[2.1+(i%3)*.48, 1.25+(i%5)*.24, 2.15+(i%3)*.25],i*.73);
  }
  kit.place(stump, -4.2,height(-4.2,13.1)-.18,13.1,1.42,.37);
  kit.place(stump, 4.25,height(4.25,21.3)-.18,21.3,1.2,1.36);
  kit.place(cliff, 13.1, -3.67, 5.1, [5.5, 7.2, 12.0], .12);
  kit.place(cliff, -13.8, -3.73, 20.0, [4.5, 7.9, 9.9], Math.PI + .25);
  const floor = await kit.material('Forest leaf litter', 'forest_ground_04', [.53,.65,.47,1]);
  const shore = await kit.material('Wet riverbank', 'brown_mud_rocks_01', [.48,.60,.50,1]);
  kit.surface('West slope', shore, -4.8, -3.55, 0, 26, 4, 18, height, .42);
  kit.surface('East slope', shore, 3.55, 4.8, 0, 26, 4, 18, height, .42);
  kit.surface('West forest floor', floor, -22, -4.8, 0, 26, 9, 18, height, .32);
  kit.surface('East forest floor', floor, 4.8, 22, 0, 26, 9, 18, height, .32);
  await kit.finish(far ? 'rainforest-distance' : 'rainforest', far ? .19 : .63, far ? 320 : 768);
}

async function waterAndCascade() {
  const kit = new SceneKit('Flowing river');
  const water = await kit.material('River reflections','dry_river_pebbles',[.063,.19,.158,1]);
  const normalPng = execFileSync('python', [imageTool, '--river-normal'], {maxBuffer: 2 * 1024 * 1024});
  const normal = kit.document.createTexture('Water normal').setImage(normalPng).setMimeType('image/png');
  water.setNormalTexture(normal).setNormalScale(.48).setRoughnessFactor(.24).setMetallicFactor(.28)
    .setMetallicRoughnessTexture(null).setOcclusionTexture(null);
  const extension = kit.document.createExtension(KHRTextureTransform);
  water.getNormalTextureInfo().setExtension('KHR_texture_transform', extension.createTransform().setScale([.78,1]));
  kit.surface('River surface', water, -22,22,0,26,1,1,() => -3.49,8/26);
  await kit.finish('river-water');

  const cascade = new SceneKit('Cascade');
  const cliff = await cascade.load('rock_face_02');
  const moss = await cascade.load('rock_moss_set_01');
  const ferns = await cascade.load('fern_02');
  cascade.place(cliff, 0,-1.20,-1.73,[5.85,7.52,3.2],.12);
  cascade.place(await cascade.load('rocky-waterfall'), 0,-1.09,0,[4.55,6.7,3.55],0);
  cascade.place([moss[1]], -1.49,-1.32,1.3,[2.25,2.02,2.36],.56);
  cascade.place([moss[2]], 1.60,-1.38,1.3,[2.03,2.24,2.18],1.16);
  cascade.place([moss[3]], 1.72,.07,.59,[1.82,3.18,1.56],-.31);
  cascade.place([moss[4]], -1.92,.7,.38,[1.45,2.44,2.03],.45);
  cascade.place([ferns[0]], -1.68,.63,1.17,1.95,.75);
  cascade.place([ferns[1]], 1.80,1.29,1.17,1.65,-.51);
  await cascade.finish('waterfall');
}

function spans(fork) {
  return fork ? [[0,7,0,4.96],[7,19,-1.52,1.92],[7,19,1.52,1.92],[19,26,0,4.96]]
    : [[0,12.1875,0,4.96],[13.8125,26,0,4.96]];
}

async function track(zone, fork) {
  const kit = new SceneKit(zone);
  const pier = await kit.load('modular_wooden_pier');
  const planks = pier.filter(node => node.name === 'modular_wooden_pier_planks');
  const poles = pier.filter(node => node.name === 'modular_wooden_pier_poles');
  const ruins = zone === 'ruins';
  const stone = ruins ? await kit.material('Mossy masonry','mossy_stone_wall',[.81,.85,.71,1]) : null;
  const paint = kit.document.createMaterial('Trail markings').setBaseColorFactor([.83,.24,.037,1]).setMetallicFactor(0);
  for (const [start,end,x,width] of spans(fork)) {
    const repeats = Math.ceil((end-start)/2.75);
    const d = (end-start)/repeats;
    for (let i=0;i<repeats;i++) {
      const z = start + d*(i+.5);
      if (ruins) kit.box(stone,[x,-.11,z],[width,.22,d-.014],.72);
      else kit.place(planks,x,-.245,z,[width,.275,d-.012],0);
    }
  }
  for (const side of [-1,1]) {
    for (let z = 1.625; z < 26; z += 3.25) {
      if (ruins) {
        kit.box(stone,[side*2.59,.17,z],[.41,.74,2.74],.6);
      } else {
        kit.place(poles,side*2.44,-2.79,z,[.7,3.75,3.28],side > 0 ? Math.PI : 0);
      }
    }
  }
  if (ruins) {
    kit.place(await kit.load('stone-archway'),0,-1.2,20.7,[10.75,7.3,3.65]);
    kit.place(await kit.load('jungle-temple-ruins'),fork ? 8.2 : -8.2,-2.1,12.35,[6.4,6.1,6.45],fork ? -.37 : .51);
  }
  if (fork) for (const x of [-1.62,1.62]) kit.box(paint,[x,.045,6.62],[1.06,.035,.21]);
  await kit.finish(zone + (fork ? '-fork0' : '0'), ruins ? 1 : .26);
}

async function patchDeck(ruins) {
  const kit = new SceneKit('Deck patch');
  if (ruins) kit.box(await kit.material('Stone deck','mossy_stone_wall',[.81,.85,.71,1]),[0,-.11,0],[1.654,.22,1.625],.72);
  else {
    const pier = await kit.load('modular_wooden_pier');
    kit.place(pier.filter(node => node.name === 'modular_wooden_pier_planks'),0,-.245,0,[1.654,.275,1.625]);
  }
  await kit.finish(ruins ? 'stone-deck' : 'wood-deck', ruins ? 1 : .42);
}

async function hazard(name) {
  const kit = new SceneKit(name);
  const paint = kit.document.createMaterial('Trail warning paint').setBaseColorFactor([.78,.21,.027,1]).setMetallicFactor(0);
  if (name === 'block') {
    const crates = await kit.load('wooden_crate_01');
    kit.place(crates,0,0,0,[1.33,.66,.9]);
    kit.place(crates,.04,.63,.05,[1.08,.42,.8],.11);
    kit.box(paint,[0,.66,-.46],[.87,.20,.025]);
  } else if (name === 'gap') {
    for (const sign of [-1,1]) kit.box(paint,[0,.038,sign*.92],[1.5,.062,.13]);
  } else {
    const trunks = await kit.load('dead_tree_trunk_02');
    if (name === 'root') {
      kit.place(trunks,0,-.17,0,[1.48,.65,1.01],.07);
      kit.box(paint,[0,.28,-.51],[.64,.09,.028]);
    } else {
      const wood = await kit.material('Weathered timber','moss_wood',[.85,.77,.60,1]);
      for (const x of [-.67,.67]) kit.box(wood,[x,.69,0],[.18,1.47,.19]);
      kit.place(trunks,0,1.05,0,[1.67,.42,.6],.02);
      kit.box(paint,[0,1.19,-.31],[1.06,.17,.06]);
    }
  }
  await kit.finish(name);
}

async function ranger() {
  const rig = pathJoin(temporary, 'explorer-reduced.glb');
  await pack('-i', resolve(cache,'explorer.glb'), '-o', rig, '-noq', '-kn', '-si', '0.065', '-sp', '-sa', '-af', '0');
  const document = await io.read(rig);
  const root = document.getRoot();
  const clip = root.listAnimations().find(animation => animation.getName().toLowerCase() === 'run');
  if (!clip || root.listSkins().length === 0) throw new Error('Missing explorer skeleton or run animation');
  const walk = root.listAnimations().find(animation => animation.getName().toLowerCase() === 'walk');
  if (!walk) throw new Error('Missing explorer walk animation');
  for (const animation of root.listAnimations()) if (animation !== clip && animation !== walk) animation.dispose();
  clip.setName('Run');
  walk.setName('Walk');
  optimizeTextures(document, 1024);
  const material = root.listMaterials()[0];
  const base = material.getBaseColorTexture();
  const original = base.getImage();
  const variants = [
    ['ranger', [0,0,0]], ['amber', [.23,.09,-.05]],
    ['river', [-.09,.12,.21]], ['orchid', [.16,-.09,.17]],
  ];
  for (const [name, mix] of variants) {
    if (name !== 'ranger') {
      base.setImage(imageBytes(original,1024,mix)).setMimeType('image/jpeg');
    }
    await finish(document,name);
  }
}

try {
  if (scope !== '--ranger-only') {
    await forest();
    await forest(true);
    await waterAndCascade();
  }
  if (!scope) {
    for (const zone of ['canopy','ruins']) for (const fork of [false,true]) await track(zone,fork);
    await patchDeck(false);
    await patchDeck(true);
    for (const name of ['block','root','beam','gap']) await hazard(name);
  }
  if (!scope || scope === '--ranger-only') await ranger();
  const previous = JSON.parse(await readFile(resolve(assets,'manifest.json'),'utf8'));
  const generated = new Set(results.map(entry => entry.file));
  const retained = previous.filter(entry => !generated.has(entry.file) && (scope || entry.file === 'coin.glb'));
  for (const entry of results) await copyFile(pathJoin(temporary, entry.file), resolve(assets,entry.file));
  const manifest = scope === '--ranger-only'
    ? previous.map(entry => results.find(result => result.file === entry.file) ?? entry)
    : [...results, ...retained];
  await writeFile(resolve(assets,'manifest.json'), JSON.stringify(manifest,null,2) + '\n');
} finally {
  await rm(temporary, {recursive:true, force:true});
}
