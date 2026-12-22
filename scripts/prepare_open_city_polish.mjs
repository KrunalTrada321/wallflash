// Usage: node scripts/prepare_open_city_polish.mjs <glTF tools directory> <downloaded animal models directory>
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const workspace = resolve(process.argv[2]);
const load = createRequire(resolve(workspace, 'package.json'));
const getModule = name => import(pathToFileURL(load.resolve(name)).href);
const {NodeIO, getBounds} = await getModule('@gltf-transform/core');
const {prune} = await getModule('@gltf-transform/functions');
const io = new NodeIO();
const scenePath = fileURLToPath(new URL('../src/assets/game/open-city/scene/', import.meta.url));

const animals = [
  ['dog', .76, 'Quaternius, Shiba Inu (Ultimate Animated Animal Pack), CC0 1.0, https://quaternius.com/packs/ultimateanimatedanimals.html'],
  ['horse', 2.15, 'Quaternius, Horse (Ultimate Animated Animal Pack), CC0 1.0, https://quaternius.com/packs/ultimateanimatedanimals.html'],
  ['cat', .42, 'Quaternius, Cat, CC0 1.0, https://poly.pizza/m/2f54vbV0In'],
];

for (const [name, height, source] of animals) {
  const doc = await io.read(resolve(process.argv[3], `${name}.glb`));
  const root = doc.getRoot();
  const scene = root.listScenes()[0];
  const bounds = getBounds(scene);
  const scale = height / (bounds.max[1] - bounds.min[1]);
  const alignment = doc.createNode('City scale and ground alignment').setScale([scale, scale, scale])
    .setTranslation([0, -bounds.min[1] * scale, 0]);
  scene.listChildren().forEach(node => {scene.removeChild(node); alignment.addChild(node);});
  scene.addChild(alignment);
  for (const skin of root.listSkins()) skin.setSkeleton(alignment);
  root.getAsset().copyright = source;
  for (const animation of root.listAnimations()) {
    if (animation.getName().endsWith('|Walk')) continue;
    for (const sampler of animation.listSamplers()) sampler.dispose();
    animation.dispose();
  }
  await doc.transform(prune({keepLeaves: true}));
  await io.write(resolve(scenePath, `city_${name}.glb`), doc);
}

function fabric(shirt) {
  const width = 256, height = 512;
  const rgb = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const edge = shirt ? y >= 59 && y < 70 || y >= 414 && y < 437 : y >= 20 && y < 42 || y >= 470;
      const panel = shirt && y >= 247 && y < 310 && (x >= 58 && x < 101 || x >= 155 && x < 198);
      const seam = shirt ? Math.abs(x - 128) < 5 && y >= 48 && y < 437 :
        y >= 42 && (Math.abs(x - 33) < 4 || Math.abs(x - 223) < 4 || y < 150 && Math.abs(x - 128) < 3);
      const stitching = seam && y % 8 < 4;
      const value = stitching ? 247 : panel || seam ? 186 : edge ? 206 : 245 - ((x + y) % 3) * 4;
      rgb.fill(value, (y * width + x) * 3, (y * width + x + 1) * 3);
    }
  }
  return execFileSync('python', ['-c',
    `import sys; from PIL import Image; Image.frombytes('RGB', (${width}, ${height}), sys.stdin.buffer.read()).save(sys.stdout.buffer, 'PNG')`,
  ], {input: rgb});
}

const playerPath = resolve(scenePath, 'player-npc-04.glb');
const player = await io.read(playerPath);
const playerRoot = player.getRoot();
const body = playerRoot.listNodes().find(node => node.getName() === 'BaseHuman').getMesh();
const buffer = playerRoot.listBuffers()[0];
for (const [name, bottom, top] of [
  ['Shirt', 2.34, 4.22], ['Pants', 0, 2.51],
]) {
  const primitive = body.listPrimitives().find(part => part.getMaterial().getName() === name);
  const material = primitive.getMaterial();
  const position = primitive.getAttribute('POSITION').getArray();
  const coords = new Float32Array(position.length / 3 * 2);
  for (let source = 0, uv = 0; source < position.length; source += 3, uv += 2) {
    coords[uv] = 0.5 + Math.atan2(position[source], position[source + 2] + .02) / (Math.PI * 2);
    coords[uv + 1] = Math.max(0, Math.min(1, (top - position[source + 1]) / (top - bottom)));
  }
  const existing = material.getBaseColorTexture();
  const texture = existing?.getName() === `${name} fabric` ? existing : player.createTexture(`${name} fabric`);
  texture.setImage(fabric(name === 'Shirt')).setMimeType('image/png');
  const uv = primitive.getAttribute('TEXCOORD_0');
  primitive.setAttribute('TEXCOORD_0', uv ?? player.createAccessor(`${name} weave UV`, buffer).setType('VEC2'));
  primitive.getAttribute('TEXCOORD_0').setArray(coords);
  material.setBaseColorTexture(texture);
}
await io.write(playerPath, player);
