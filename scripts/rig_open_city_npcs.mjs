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
const asset = fileURLToPath(new URL('../assets/sources/open-city/characters/20_npc_characters_pack_-_lowpoly.glb', import.meta.url));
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
  const cell = 0.4;
  if (!samples.grid) {
    samples.grid = new Map();
    for (const sample of samples) {
      const key = sample.center.map(v => Math.floor(v / cell)).join('/');
      if (!samples.grid.has(key)) samples.grid.set(key, []);
      samples.grid.get(key).push(sample);
    }
  }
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
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
      for (let shell = 0; shell <= 16; shell++) {
        for (let ix = cx - shell; ix <= cx + shell; ix++) {
          for (let iy = cy - shell; iy <= cy + shell; iy++) {
            for (let iz = cz - shell; iz <= cz + shell; iz++) {
              if (Math.max(Math.abs(ix - cx), Math.abs(iy - cy), Math.abs(iz - cz)) !== shell) continue;
              for (const sample of samples.grid.get(`${ix}/${iy}/${iz}`) ?? []) {
                const [sx, sy, sz] = sample.center;
                if ((y < 2.05 || Math.abs(x) > 0.65) && x * sx < 0) continue;
                const distance = (x - sx) ** 2 + (y - sy) ** 2 + (z - sz) ** 2;
                if (nearest.length === 5 && distance >= nearest[4].distance) continue;
                let index = nearest.length;
                while (index > 0 && nearest[index - 1].distance > distance) index--;
                nearest.splice(index, 0, {distance, sample});
                if (nearest.length > 5) nearest.pop();
              }
            }
          }
        }
        const boundary = Math.min(x - (cx - shell) * cell, (cx + shell + 1) * cell - x,
          y - (cy - shell) * cell, (cy + shell + 1) * cell - y,
          z - (cz - shell) * cell, (cz + shell + 1) * cell - z);
        if (nearest.length === 5 && nearest[4].distance <= boundary * boundary) break;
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
    const part = y > 2.42 && y < 4.13 && x < 2.04 ? 1 : y >= -0.05 && y <= 2.42 ? 2 : 0;
    groups[part].push(...face);
  }
  return groups;
}

// Small rigid details follow the existing head joint; no additional skeletons or textures.
function stylePlayer(doc, buffer) {
  const root = doc.getRoot();
  const head = root.listNodes().find(node => node.getName() === 'Head');
  const hair = doc.createMaterial('Espresso swept hair').setBaseColorFactor([0.025, 0.017, 0.013, 1]).setRoughnessFactor(0.82);
  const frame = doc.createMaterial('Satin champagne frames').setBaseColorFactor([0.66, 0.48, 0.22, 1]).setMetallicFactor(0.75).setRoughnessFactor(0.3);
  const lens = doc.createMaterial('Midnight blue lenses').setBaseColorFactor([0.018, 0.055, 0.09, 1]).setMetallicFactor(0.45).setRoughnessFactor(0.18);
  function shape(material) {
    return {material, positions: [], normals: [], indices: []};
  }
  function box(part, x, y, z, w, h, d) {
    const vertices = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]
      .map(([a,b,c]) => [x+a*w/2,y+b*h/2,z+c*d/2]);
    for (const [face, normal] of [[[0,3,2,1],[0,0,-1]],[[4,5,6,7],[0,0,1]],[[0,4,7,3],[-1,0,0]],[[1,2,6,5],[1,0,0]],[[3,7,6,2],[0,1,0]],[[0,1,5,4],[0,-1,0]]]) {
      const n = part.positions.length/3;
      for (const i of face) {part.positions.push(...vertices[i]); part.normals.push(...normal);}
      part.indices.push(n,n+1,n+2,n,n+2,n+3);
    }
  }
  function ellipsoid(part, cx, cy, cz, rx, ry, rz, sweep = 0) {
    const start = part.positions.length/3, rings = 8, sides = 16;
    for (let r=0;r<=rings;r++) for(let a=0;a<=sides;a++) {
      const phi=r/rings*Math.PI, theta=a/sides*Math.PI*2;
      const x=Math.sin(phi)*Math.cos(theta), y=Math.cos(phi), z=Math.sin(phi)*Math.sin(theta);
      part.positions.push(cx+rx*x,cy+ry*y,cz+rz*z-sweep*Math.max(0,y));
      const nx=x/rx, ny=y/ry, nz=z/rz, length=Math.hypot(nx,ny,nz);
      part.normals.push(nx/length,ny/length,nz/length);
      if(r<rings && a<sides) {const i=start+r*(sides+1)+a;part.indices.push(i,i+1,i+sides+1,i+1,i+sides+2,i+sides+1);}
    }
  }
  function attach(name, parts) {
    const mesh=doc.createMesh(name);
    for(const part of parts) mesh.addPrimitive(doc.createPrimitive().setMaterial(part.material)
      .setAttribute('POSITION',doc.createAccessor(name+' position',buffer).setType('VEC3').setArray(Float32Array.from(part.positions)))
      .setAttribute('NORMAL',doc.createAccessor(name+' normal',buffer).setType('VEC3').setArray(Float32Array.from(part.normals)))
      .setIndices(doc.createAccessor(name+' indices',buffer).setType('SCALAR').setArray(Uint16Array.from(part.indices))));
    const node=root.listNodes().find(node=>node.getName()===name) ?? doc.createNode(name);
    node.setMesh(mesh).setTranslation([0,0,0]); head.addChild(node);
  }
  const styled=shape(hair);
  ellipsoid(styled,0,0.57,-0.02,0.32,0.18,0.31,0.045);
  ellipsoid(styled,-0.025,0.68,0.06,0.29,0.16,0.25,0.11);
  attach('Swept-back hair',[styled]);
  const frames=shape(frame), lenses=shape(lens);
  for(const side of [-1,1]) {
    const x=side*0.135;
    box(lenses,x,0.265,0.461,0.174,0.103,0.012);
    box(frames,x,0.327,0.466,0.203,0.018,0.025);
    box(frames,x,0.203,0.466,0.203,0.018,0.025);
    for(const edge of [-1,1]) box(frames,x+edge*0.097,0.265,0.466,0.014,0.118,0.025);
    box(frames,side*0.243,0.3,0.19,0.018,0.021,0.55);
  }
  box(frames,0,0.292,0.466,0.068,0.02,0.025);
  attach('Sunglasses',[frames,lenses]);
}

const characters = [
  {number: 4, donor: 'hero', name: 'player-npc-04', top: 4.845, floor: 0, reach: 2.59, armHeight: 3.80, ratio: 0.85, size: 1024},
  ...Array.from({length: 20}, (_, i) => ({number: i + 1,
    donor: i === 6 ? 'runner' : 'courier', name: `pedestrian-npc-${String(i + 1).padStart(2, '0')}`,
    top: i === 6 ? 4.635 : 4.845, floor: i === 6 ? -0.018 : 0,
    reach: i === 6 ? 2.51 : 2.59, armHeight: i === 6 ? 3.64 : 3.80, ratio: 0.65, size: 512})),
];

const skinSamples = new Map();
for (const character of characters.filter(item => !process.env.OPEN_CITY_PLAYER_ONLY || item.donor === 'hero')) {
  const doc = await io.read(fileURLToPath(new URL('../assets/sources/open-city/characters/' + character.donor + '.glb', import.meta.url)));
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
  if (!skinSamples.has(character.donor)) skinSamples.set(character.donor, donorSamples(donor));
  const {joints, weights} = transferSkin(positions, skinSamples.get(character.donor));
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
      .setMetallicFactor(0).setRoughnessFactor(player && i === 1 ? 0.62 : 0.84);
    if (player && i > 0) material.setBaseColorTexture(null);
    const primitive = doc.createPrimitive().setMaterial(material).setIndices(
      doc.createAccessor('Indices', buffer).setType('SCALAR').setArray(Uint16Array.from(faces)));
    for (const [key, accessor] of Object.entries(accessors)) primitive.setAttribute(key, accessor);
    if (player && i > 0) {
      const colors = new Float32Array(positions.length);
      for (let v = 0; v < positions.length; v += 3) {
        const x = Math.abs(positions[v]), y = positions[v + 1], z = positions[v + 2];
        let color = i === 1 ? [0.026, 0.055, 0.11] : [0.045, 0.052, 0.065];
        if (i === 1 && y > 3.2 && x < 0.29 && z > 0.18) color = [0.78, 0.8, 0.76];
        if (i === 1 && (y < 2.62 || x > 1.72)) color = [0.012, 0.018, 0.03];
        if (i === 2 && y < 0.6) color = [0.76, 0.8, 0.82];
        colors.set(color, v);
      }
      primitive.setAttribute('COLOR_0', doc.createAccessor('Tailored outfit', buffer).setType('VEC3').setArray(colors));
    }
    mesh.addPrimitive(primitive);
  });
  body.setMesh(mesh);
  donor.dispose();
  if (player) {
    // NPC 04's face sits higher and farther forward than the donor's.
    stylePlayer(doc, buffer);
  }
  root.setExtras({...root.getExtras(), npcPack: source.getRoot().getAsset().extras});
  await doc.transform(weld(), simplify({simplifier: MeshoptSimplifier, ratio: Math.min(character.ratio, (player ? 5500 : 3500) / (indices.length / 3)), error: 0.012}), prune({keepLeaves: true}));
  const triangles = mesh.listPrimitives().reduce((count, primitive) => count + primitive.getIndices().getCount() / 3, 0);
  console.log(`${character.name}: ${triangles} triangles, ${root.listAnimations().length} clips`);
  await io.write(resolve(output, character.name + '.glb'), doc);
}
