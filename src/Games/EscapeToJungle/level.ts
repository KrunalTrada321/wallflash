import level from './floodedGate.json';

export const LEVEL = level;
export const STEP = 1 / 60;
export const LEVELS = [LEVEL];
const LAYOUT_JSON = JSON.stringify(LEVEL);

export type Puzzle = 'yard' | 'river';
export type Action = 'crate' | 'diverter' | 'crank' | 'root' | 'marker';
export type ResetCause = 'water' | 'boar' | 'restart';
export type Checkpoint = {
  levelId: string;
  contentVersion: number;
  checkpoint: number;
  gate: boolean;
  detent: number;
  bridge: boolean;
  coins: string[];
  complete: boolean;
};
export type Adventure = {
  saved: Checkpoint;
  x: number;
  z: number;
  heading: number;
  speed: number;
  crateZ: number;
  grip: number;
  crossedRoot: boolean;
  time: number;
  stride: number;
  stepTime: number;
  focusUntil: number;
  action: Action | null;
  revision: number;
  resets: number;
  cause: ResetCause | null;
};

function layout(): typeof level {
  'worklet';
  const runtime = globalThis as typeof globalThis & {escapeJungleLayout?: typeof level};
  return runtime.escapeJungleLayout ??= JSON.parse(LAYOUT_JSON);
}

export function freshCheckpoint(): Checkpoint {
  'worklet';
  const {id, contentVersion} = layout();
  return {levelId: id, contentVersion, checkpoint: 0, gate: false, detent: 0, bridge: false, coins: [], complete: false};
}

export function createAdventure(start: Checkpoint): Adventure {
  'worklet';
  const route = layout();
  const point = route.checkpoints[start.checkpoint];
  return {
    saved: {...start, coins: [...start.coins]},
    x: point.x, z: point.z, heading: 0, speed: 0,
    crateZ: start.gate ? route.crate.plate : route.crate.z,
    grip: 0, crossedRoot: false, time: 0, stride: 0, stepTime: 0, focusUntil: 0,
    action: null, revision: 0, resets: 0, cause: null,
  };
}

function near(x: number, z: number, target: {x: number; z: number}, radius: number) {
  'worklet';
  return (x - target.x) ** 2 + (z - target.z) ** 2 <= radius ** 2;
}

function inside(x: number, z: number, box: {x0: number; x1: number; z0: number; z1: number}, padding = 0) {
  'worklet';
  return x >= box.x0 - padding && x <= box.x1 + padding && z >= box.z0 - padding && z <= box.z1 + padding;
}

export function boarPose(time: number) {
  'worklet';
  const route = layout().boar;
  const cycle = Math.floor(time / route.cycle);
  const phase = time % route.cycle;
  const outbound = cycle % 2 === 0;
  const fraction = Math.max(0, Math.min(1, (phase - route.entry) / (route.exit - route.entry)));
  const x = route.x0 + (route.x1 - route.x0) * (outbound ? fraction : 1 - fraction);
  return {x, z: route.z, heading: outbound ? Math.PI / 2 : -Math.PI / 2,
    moving: phase >= route.entry && phase < route.exit, warning: phase >= route.warning && phase < route.entry};
}

export function interaction(run: Adventure): Action | null {
  'worklet';
  const route = layout();
  const {x, z, saved} = run;
  if (!saved.gate && (run.grip !== 0 || near(x, z, {x: route.crate.x, z: run.crateZ}, 2.1))) return 'crate';
  if (saved.gate && !saved.bridge && near(x, z, route.diverter, 1.9)) return 'diverter';
  if (saved.gate && !saved.bridge && near(x, z, route.crank, 1.95)) return 'crank';
  if (saved.bridge && near(x, z, route.root, 2.8) && Math.abs(z - route.root.z) <= 1.65) return 'root';
  if (saved.gate && saved.bridge && near(x, z, route.marker, 1.8)) return 'marker';
  return null;
}

export function resetAdventure(run: Adventure, cause: ResetCause) {
  'worklet';
  const route = layout();
  const point = route.checkpoints[run.saved.checkpoint];
  run.x = point.x;
  run.z = point.z;
  run.speed = 0;
  run.heading = 0;
  run.grip = 0;
  run.crateZ = run.saved.gate ? route.crate.plate : route.crate.z;
  run.time = 0;
  run.focusUntil = 0;
  run.stepTime = 0;
  run.crossedRoot = false;
  run.resets += 1;
  run.cause = cause;
  run.action = interaction(run);
}

export function applyInteraction(run: Adventure, reset = false) {
  'worklet';
  if (run.saved.complete) return;
  const route = layout();
  switch (interaction(run)) {
    case 'crate':
      if (reset) {
        run.grip = 0;
        run.crateZ = route.crate.z;
        if (near(run.x, run.z, {x: route.crate.x, z: run.crateZ}, 1.3)) run.x = route.crate.x + 1.4;
      } else if (run.grip !== 0) run.grip = 0;
      else {
        run.grip = run.z < run.crateZ ? -1 : 1;
        run.x = route.crate.x;
        run.z = run.crateZ + run.grip * 1.18;
        run.heading = run.grip < 0 ? 0 : Math.PI;
      }
      break;
    case 'diverter':
    case 'crank':
      if (reset) {
        run.saved.detent = 0;
        run.revision += 1;
      } else if (interaction(run) === 'diverter') {
        run.saved.detent = (run.saved.detent + 1) % 3;
        run.revision += 1;
      } else if (run.saved.detent === 2) {
        run.saved.bridge = true;
        run.revision += 1;
      }
      run.focusUntil = run.time + .72;
      break;
    case 'root':
      if (!reset && run.stepTime <= 0) {
        const direction = run.z <= route.root.z ? 1 : -1;
        run.z = route.root.z + direction * 1.32;
        run.heading = direction > 0 ? 0 : Math.PI;
        run.stepTime = .46;
        run.crossedRoot ||= direction > 0;
      }
      break;
    case 'marker':
      if (!reset && run.crossedRoot) {
        run.saved.complete = true;
        run.revision += 1;
      }
  }
  run.action = interaction(run);
}

function walk(run: Adventure, x: number, z: number) {
  'worklet';
  const route = layout();
  const onBank = route.ground.some(box => inside(x, z, box, .03));
  const overRiver = z > route.bridge.z0 && z < route.bridge.z1 && Math.abs(x) < 7.2;
  if (overRiver && !(run.saved.bridge && inside(x, z, route.bridge))) {
    resetAdventure(run, 'water');
    return false;
  }
  if (!onBank && !(run.saved.bridge && inside(x, z, route.bridge))) return true;
  if (route.walls.some(box => inside(x, z, box, .24))) return true;
  if (!run.saved.gate && Math.abs(z - route.gate.z) < .55) return true;
  if (!run.saved.gate && Math.abs(x - route.crate.x) < .72 && Math.abs(z - run.crateZ) < .74) return true;
  if (Math.abs(z - route.root.z) < .57 && x > -8.2 && x < -1.8) return true;
  if (near(x, z, route.diverter, .74) || near(x, z, route.crank, .70)) return true;
  run.x = x;
  run.z = z;
  return true;
}

export function stepAdventure(run: Adventure, inputX: number, inputZ: number, dt?: number) {
  'worklet';
  const step = dt ?? STEP;
  if (run.saved.complete) return;
  const route = layout();
  run.time += step;
  run.stepTime = Math.max(0, run.stepTime - step);
  const beforeX = run.x, beforeZ = run.z;
  if (run.grip) {
    const next = Math.max(route.crate.z - 1.7, Math.min(route.crate.plate, run.crateZ + inputZ * step * 1.38));
    run.crateZ = next;
    run.z = next + run.grip * 1.18;
    if (next >= route.crate.plate - .06) {
      run.crateZ = route.crate.plate;
      run.grip = 0;
      run.saved.gate = true;
      run.revision += 1;
    }
  } else if (run.stepTime === 0) {
    const magnitude = Math.max(1, Math.hypot(inputX, inputZ));
    const scale = step * 2.15 / magnitude;
    if (!walk(run, run.x + inputX * scale, run.z) || !walk(run, run.x, run.z + inputZ * scale)) return;
    if (Math.hypot(inputX, inputZ) > .06) run.heading = Math.atan2(inputX, inputZ);
  }
  const distance = Math.hypot(run.x - beforeX, run.z - beforeZ);
  run.speed = distance / step;
  run.stride += distance;
  if (run.saved.bridge && run.z >= 57 && run.saved.checkpoint < 2) {
    run.saved.checkpoint = 2;
    run.revision += 1;
  } else if (run.saved.gate && run.z >= 27.4 && run.saved.checkpoint < 1) {
    run.saved.checkpoint = 1;
    run.revision += 1;
  }
  if (run.z >= 77 && run.z <= 84) {
    const boar = boarPose(run.time);
    if (boar.moving && near(run.x, run.z, boar, 1.15)) {
      resetAdventure(run, 'boar');
      return;
    }
  }
  for (const coin of route.coins) {
    if (!run.saved.coins.includes(coin.id) && near(run.x, run.z, coin, .76)) {
      run.saved.coins.push(coin.id);
      run.revision += 1;
    }
  }
  if (run.saved.gate && run.saved.bridge && run.crossedRoot && near(run.x, run.z, route.marker, 1.55)) {
    run.saved.complete = true;
    run.revision += 1;
  }
  run.action = interaction(run);
}
