import city from './waterfront.json';

export const DELIVERY_SECONDS = 90;
export const SIMULATION_STEP = 1 / 60;
export const DELIVERY_REWARD = 120;
export const BASE_SPEED = 42;
export const MAX_ENGINE_LEVEL = 3;
const HALF_PI = Math.PI / 2;
const HERO_RADIUS = 0.35;
const CAR_RADIUS = 1.2;
const WALK_SPEED = 2.25;
const RUN_SPEED = 6.2;
const COLLISION_CELL = 32;
const collisionGrid: Record<string, typeof city.buildings> = {};
for (const building of city.buildings) {
  const minX = Math.floor((building.x - building.width / 2 - 1.25) / COLLISION_CELL);
  const maxX = Math.floor((building.x + building.width / 2 + 1.25) / COLLISION_CELL);
  const minZ = Math.floor((building.z - building.depth / 2 - 1.25) / COLLISION_CELL);
  const maxZ = Math.floor((building.z + building.depth / 2 + 1.25) / COLLISION_CELL);
  for (let x = minX; x <= maxX; x += 1) {
    for (let z = minZ; z <= maxZ; z += 1) {
      (collisionGrid[`${x}/${z}`] ??= []).push(building);
    }
  }
}

function nearbyBuildings(x: number, z: number) {
  'worklet';
  return collisionGrid[`${Math.floor(x / COLLISION_CELL)}/${Math.floor(z / COLLISION_CELL)}`];
}

export type MissionStatus = 'ready' | 'running' | 'delivered' | 'expired';

export function createWorld() {
  return {
    walking: true,
    heroX: city.spawn.x,
    heroZ: city.spawn.z,
    heroYaw: HALF_PI,
    heroPace: 0,
    lift: 0,
    verticalSpeed: 0,
    swimming: false,
    swimX: 0,
    swimZ: 0,
    stride: 0,
    gait: 0,
    steps: 0,
    carX: city.parking.x,
    carZ: city.parking.z,
    carYaw: HALF_PI,
    speed: 0,
    steering: 0,
    nitro: 1,
    boosting: false,
    boostLocked: false,
    sprinting: false,
    moveYaw: HALF_PI,
    reverseHold: 0,
    exitRequested: false,
    exitBlocked: false,
    walkingYaw: HALF_PI,
    attempt: 0,
    mission: 'ready' as MissionStatus,
    checkpoint: 0,
    remaining: DELIVERY_SECONDS,
  };
}

export type World = ReturnType<typeof createWorld>;

export function freeSpace(x: number, z: number, radius: number, allowWater = false) {
  'worklet';
  const {west, east, north, south} = city.bounds;
  if (x - radius < west + 1 || x + radius > (allowWater ? city.water.limitX : east)
    || z - radius < north + 1 || z + radius > south - 1) {
    return false;
  }
  const buildings = nearbyBuildings(x, z);
  for (const building of buildings || []) {
    if (
      Math.abs(x - building.x) < building.width / 2 + radius &&
      Math.abs(z - building.z) < building.depth / 2 + radius
    ) {
      return false;
    }
  }
  if (Math.hypot(x - 28, z - 29) < 3.75 + radius) {
    return false;
  }
  return true;
}

export function groundHeight(x: number, z: number) {
  'worklet';
  if (x > city.bounds.east) return city.water.surface - 1.0;
  for (const district of city.districts) {
    if (x >= district.minX && x <= district.maxX && z >= district.minZ && z <= district.maxZ) {
      return 0.18;
    }
  }
  return x > 71 ? 0.18 : 0;
}

type TrafficPosition = {x: number; z: number};

function carFits(x: number, z: number, yaw: number, traffic: readonly TrafficPosition[]) {
  'worklet';
  const dx = Math.sin(yaw) * 1.08;
  const dz = Math.cos(yaw) * 1.08;
  if (!freeSpace(x + dx, z + dz, CAR_RADIUS) || !freeSpace(x - dx, z - dz, CAR_RADIUS)) return false;
  for (const car of traffic) {
    if (Math.hypot(x + dx - car.x, z + dz - car.z) < 2.2 || Math.hypot(x - dx - car.x, z - dz - car.z) < 2.2) {
      return false;
    }
  }
  return true;
}

function heroFits(world: World, x: number, z: number) {
  'worklet';
  if ((x > city.bounds.east) !== world.swimming && world.lift < 0.9) {
    let nearLadder = false;
    for (const access of city.water.accessZ) {
      if (Math.abs(z - access) < 4.5) nearLadder = true;
    }
    if (!nearLadder) return false;
  }
  const dx = x - world.carX;
  const dz = z - world.carZ;
  const along = Math.sin(world.carYaw) * dx + Math.cos(world.carYaw) * dz;
  const side = Math.cos(world.carYaw) * dx - Math.sin(world.carYaw) * dz;
  const bodyClear = Math.abs(along) >= 2.18 + HERO_RADIUS || Math.abs(side) >= 0.96 + HERO_RADIUS;
  return bodyClear && freeSpace(x, z, HERO_RADIUS, true);
}

export function canEnter(world: World) {
  'worklet';
  const dx = world.heroX - world.carX;
  const dz = world.heroZ - world.carZ;
  const along = Math.sin(world.carYaw) * dx + Math.cos(world.carYaw) * dz;
  const side = Math.cos(world.carYaw) * dx - Math.sin(world.carYaw) * dz;
  return !world.swimming && world.lift < 0.3 && Math.abs(along) < 1.7 && Math.abs(side) > 0.8 && Math.abs(side) < 2.8;
}

function exitVehicle(world: World) {
  'worklet';
  world.exitRequested = false;
  const candidates = [Math.PI / 2, -Math.PI / 2, Math.PI, 0, Math.PI / 4, -Math.PI / 4, 3 * Math.PI / 4, -3 * Math.PI / 4];
  for (const angle of candidates) {
    const distance = Math.abs(Math.cos(angle)) > 0.5 ? 2.65 : 1.75;
    const exitX = world.carX + Math.sin(world.carYaw + angle) * distance;
    const exitZ = world.carZ + Math.cos(world.carYaw + angle) * distance;
    if (exitX < city.bounds.east && heroFits(world, exitX, exitZ)) {
      world.heroX = exitX;
      world.heroZ = exitZ;
      world.heroYaw = world.carYaw;
      world.walkingYaw = world.carYaw;
      world.walking = true;
      world.sprinting = false;
      world.moveYaw = world.carYaw;
      world.boosting = false;
      world.boostLocked = false;
      world.stride = 0;
      world.heroPace = 0;
      world.lift = 0;
      world.verticalSpeed = 0;
      world.speed = 0;
      world.steering = 0;
      world.reverseHold = 0;
      return;
    }
  }
  world.exitBlocked = true;
}

export function toggleVehicle(world: World) {
  'worklet';
  world.exitBlocked = false;
  if (world.walking) {
    if (canEnter(world)) {
      world.walking = false;
      world.sprinting = false;
      world.heroPace = 0;
      world.stride = 0;
    }
    return;
  }
  world.exitRequested = !world.exitRequested;
  if (world.exitRequested && Math.abs(world.speed) < 0.2) {
    exitVehicle(world);
  }
}

export function startDelivery(world: World, attempt: number) {
  'worklet';
  world.attempt = attempt;
  world.mission = 'running';
  world.checkpoint = 0;
  world.remaining = DELIVERY_SECONDS;
  // Every attempt starts at the same point in the parked car.
  world.walking = false;
  world.stride = 0;
  world.heroPace = 0;
  world.lift = 0;
  world.verticalSpeed = 0;
  world.swimming = false;
  world.carX = city.parking.x;
  world.carZ = city.parking.z;
  world.carYaw = HALF_PI;
  world.speed = 0;
  world.steering = 0;
  world.nitro = 1;
  world.boosting = false;
  world.boostLocked = false;
  world.sprinting = false;
  world.reverseHold = 0;
  world.exitRequested = false;
  world.exitBlocked = false;
}

function approach(from: number, to: number, amount: number) {
  'worklet';
  return from < to ? Math.min(to, from + amount) : Math.max(to, from - amount);
}

function drive(world: World, steer: number, gas: number, brake: number, level: number, nitro: boolean, dt: number, traffic: readonly TrafficPosition[]) {
  'worklet';
  if (!nitro) world.boostLocked = false;
  world.boosting = nitro && !world.boostLocked && world.nitro > 0 && brake < 0.05 && !world.exitRequested;
  if (world.boosting) {
    world.nitro = Math.max(0, world.nitro - dt / 4);
    world.boostLocked = world.nitro === 0;
  } else if (!nitro) {
    world.nitro = Math.min(1, world.nitro + dt / 7);
  }
  let speed = world.speed;

  if (world.exitRequested) {
    speed = approach(speed, 0, 45 * dt);
  } else if (brake > 0.05) {
    if (speed > 0.15) {
      speed = approach(speed, 0, 32 * brake * dt);
      world.reverseHold = 0;
    } else {
      world.reverseHold += dt;
      if (world.reverseHold > 0.26) {
        speed = Math.max(-8, speed - 8 * brake * dt);
      }
    }
  } else {
    world.reverseHold = 0;
    const maxSpeed = BASE_SPEED + level * 3 + (world.boosting ? 23 : 0);
    const throttle = world.boosting ? 1 : gas;
    const target = maxSpeed * throttle;
    const acceleration = speed > target ? 6 : world.boosting ? 25 : 12 + level * 1.3;
    speed = approach(speed, target, acceleration * dt);
  }

  world.steering += ((world.exitRequested ? 0 : steer) - world.steering) * (1 - Math.exp(-13 * dt));
  const grip = Math.min(1, Math.abs(speed) / 3.5);
  const turnRate = 2.10 / (1 + Math.abs(speed) * 0.043);
  const yaw = world.carYaw - world.steering * Math.sign(speed) * grip * turnRate * dt;
  const nextX = world.carX + Math.sin(yaw) * speed * dt;
  const nextZ = world.carZ + Math.cos(yaw) * speed * dt;
  if (carFits(nextX, nextZ, yaw, traffic)) {
    world.carX = nextX;
    world.carZ = nextZ;
    world.carYaw = yaw;
  } else {
    speed = 0;
    // Allow the wheels to turn the car away from an obstacle if the new footprint is clear.
    if (carFits(world.carX, world.carZ, yaw, traffic)) {
      world.carYaw = yaw;
    }
  }
  world.speed = speed;
  if (world.exitRequested && Math.abs(speed) < 0.2) {
    exitVehicle(world);
  }
}

export function jump(world: World) {
  'worklet';
  if (!world.walking || world.swimming || world.lift > 0 || world.verticalSpeed !== 0) return false;
  world.verticalSpeed = 5.1;
  return true;
}

export function stepWorld(
  world: World,
  steer: number,
  forward: number,
  throttle: number,
  brake: number,
  orbit: number,
  engineLevel: number,
  autoRun = false,
  carSteer = 0,
  nitro = false,
  traffic: readonly TrafficPosition[] = [],
) {
  'worklet';
  const dt = SIMULATION_STEP;
  if (world.walking) {
    const yaw = world.walkingYaw + orbit;
    const input = Math.min(1, Math.hypot(steer, forward));
    const autoForward = autoRun && input < 0.12 && !world.swimming;
    world.sprinting = !world.swimming && (autoRun || input >= (world.sprinting ? 0.81 : 0.94));
    let dx = autoForward ? Math.sin(yaw) : Math.sin(yaw) * forward - Math.cos(yaw) * steer;
    let dz = autoForward ? Math.cos(yaw) : Math.cos(yaw) * forward + Math.sin(yaw) * steer;
    if (world.swimming) {
      const drag = 1 - Math.exp(-4.4 * dt);
      world.swimX += (dx - world.swimX) * drag;
      world.swimZ += (dz - world.swimZ) * drag;
      dx = world.swimX;
      dz = world.swimZ;
    }
    const strength = Math.min(1, Math.hypot(dx, dz));
    const sprintSpeed = RUN_SPEED * (autoRun ? 1 : 0.80 + strength * 0.20);
    const targetSpeed = strength > 0.06 ? world.swimming ? 2.55 * strength :
      world.sprinting ? sprintSpeed : WALK_SPEED * strength : 0;
    const wasMoving = world.stride > 0.10;
    world.stride = targetSpeed ? approach(world.stride, targetSpeed, (world.stride > targetSpeed ? 15 : 10.5) * dt) : 0;
    world.heroPace = 0;
    if (targetSpeed) {
      const previousX = world.heroX;
      const previousZ = world.heroZ;
      const requestedYaw = Math.atan2(dx, dz);
      const deltaYaw = requestedYaw - world.moveYaw;
      const turn = Math.atan2(Math.sin(deltaYaw), Math.cos(deltaYaw));
      world.moveYaw = world.sprinting && wasMoving ? world.moveYaw + turn * (1 - Math.exp(-14 * dt)) : requestedYaw;
      const move = dt * world.stride;
      const x = world.heroX + Math.sin(world.moveYaw) * move;
      const z = world.heroZ + Math.cos(world.moveYaw) * move;
      if (heroFits(world, x, world.heroZ)) world.heroX = x;
      if (heroFits(world, world.heroX, z)) world.heroZ = z;
      const movedX = world.heroX - previousX;
      const movedZ = world.heroZ - previousZ;
      const distance = Math.hypot(movedX, movedZ);
      world.heroPace = distance / dt;
      if (distance > 0 && !world.swimming && world.lift === 0) {
        const runMix = Math.max(0, Math.min(1, (world.heroPace - 2.1) / 3.7));
        const phase = world.gait + distance / (0.88 + 0.94 * runMix);
        world.steps += Math.floor(phase) - Math.floor(world.gait);
        world.gait = phase % 2;
      }
      const targetYaw = distance > 0.0001 ? Math.atan2(movedX, movedZ) : world.moveYaw;
      const difference = targetYaw - world.heroYaw;
      world.heroYaw += Math.atan2(Math.sin(difference), Math.cos(difference)) * (1 - Math.exp(-15 * dt));
    }
    const inWater = world.heroX > city.bounds.east;
    if (inWater !== world.swimming) {
      world.swimming = inWater;
      world.lift = inWater ? 0.42 : 0;
      world.verticalSpeed = inWater ? Math.min(0.5, world.verticalSpeed) : 0;
      world.swimX = inWater ? dx * 0.65 : 0;
      world.swimZ = inWater ? dz * 0.65 : 0;
    }
    if (world.swimming) {
      world.verticalSpeed += (-world.lift * 17 - world.verticalSpeed * 5) * dt;
      world.lift += world.verticalSpeed * dt;
    } else if (world.lift > 0 || world.verticalSpeed !== 0) {
      world.verticalSpeed -= 10.8 * dt;
      world.lift = Math.max(0, world.lift + world.verticalSpeed * dt);
      if (world.lift === 0) world.verticalSpeed = 0;
    }
  } else {
    drive(world, carSteer, throttle, brake, engineLevel, nitro, dt, traffic);
  }

  if (world.mission !== 'running') {
    return;
  }
  world.remaining = Math.max(0, world.remaining - dt);
  if (world.remaining === 0) {
    world.mission = 'expired';
    return;
  }
  const checkpoint = city.checkpoints[world.checkpoint];
  if (!world.walking && Math.hypot(world.carX - checkpoint.x, world.carZ - checkpoint.z) <= 4.8) {
    world.checkpoint += 1;
    if (world.checkpoint === city.checkpoints.length) {
      world.mission = 'delivered';
    }
  }
}

export function cameraClearance(x: number, y: number, z: number) {
  'worklet';
  const buildings = nearbyBuildings(x, z);
  for (const building of buildings || []) {
    if (
      y < building.height + 0.6 &&
      Math.abs(x - building.x) < building.width / 2 + 0.6 &&
      Math.abs(z - building.z) < building.depth / 2 + 0.6
    ) {
      return false;
    }
  }
  return true;
}
