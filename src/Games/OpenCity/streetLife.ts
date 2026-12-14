import city from './waterfront.json';
import {pedestrianPose, PEDESTRIAN_COUNT} from './pedestrians';
import {freeSpace} from './simulation';

export type Weapon = 'fists' | 'pulse' | 'scatter';
export type StreetAction = {id: number; kind: 'jump' | 'attack'; weapon: Weapon};
export const WEAPONS: readonly Weapon[] = ['fists', 'pulse', 'scatter'];
export const KNOCKDOWN_SECONDS = 3.25;
export const weaponInfo = {
  fists: {label: 'Fists', range: 2.15, cone: 0.58, cooldown: 0.32, damage: 0.60},
  pulse: {label: 'Pulse', range: 27, cone: 0.98, cooldown: 0.24, damage: 0.52},
  scatter: {label: 'Scatter', range: 13, cone: 0.88, cooldown: 0.63, damage: 1},
};

export function createPeople() {
  return Array.from({length: PEDESTRIAN_COUNT}, (_, index) => ({
    ...pedestrianPose(index, 0), routeTime: 0, flee: 0, recoil: 0, moving: true, health: 1, down: 0,
  }));
}

type Person = ReturnType<typeof createPeople>[number];

export function updatePerson(person: Person, index: number, dt: number, playerX: number, playerZ: number, onFoot: boolean, sprinting: boolean) {
  'worklet';
  const dx = playerX - person.x;
  const dz = playerZ - person.z;
  const distance = Math.hypot(dx, dz);
  if (person.down > 0) {
    person.down = Math.max(0, person.down - dt);
    person.moving = false;
    if (person.down === 0) {
      person.health = 1;
      person.flee = 3;
    }
    return;
  }
  person.recoil = Math.max(0, person.recoil - dt);
  if (person.recoil > 0) {
    const x = person.x - Math.sin(person.yaw) * dt * 0.85;
    const z = person.z - Math.cos(person.yaw) * dt * 0.85;
    if (freeSpace(x, z, 0.3)) {
      person.x = x;
      person.z = z;
    }
    person.moving = false;
    return;
  }
  if (distance < (sprinting ? 3.5 : 1.15)) person.flee = Math.max(person.flee, 1.5);
  person.flee = Math.max(0, person.flee - dt);
  if (person.flee === 0 && distance > 8) person.health = Math.min(1, person.health + dt * 0.12);
  let targetX = person.x;
  let targetZ = person.z;
  let speed = 1.5;
  if (person.flee > 0) {
    const away = distance > 0.01 ? Math.atan2(-dx, -dz) : person.yaw + 1;
    targetX += Math.sin(away) * 4;
    targetZ += Math.cos(away) * 4;
    speed = 3.6;
  } else if (onFoot && distance < 3.0) {
    const angle = Math.atan2(dx, dz) - person.yaw;
    person.yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * 0.28;
    person.moving = false;
    return;
  } else {
    let route = pedestrianPose(index, person.routeTime);
    if (Math.hypot(route.x - person.x, route.z - person.z) < 0.35) {
      person.routeTime += dt;
      route = pedestrianPose(index, person.routeTime);
    }
    targetX = route.x;
    targetZ = route.z;
    speed = route.running ? 3.6 : 1.7;
  }
  const xDelta = targetX - person.x;
  const zDelta = targetZ - person.z;
  const length = Math.hypot(xDelta, zDelta);
  person.moving = false;
  if (length < 0.01) return;
  const move = Math.min(1, dt * speed / length);
  const nextX = person.x + xDelta * move;
  const nextZ = person.z + zDelta * move;
  if (freeSpace(nextX, person.z, 0.3)) {
    person.moving = person.x !== nextX;
    person.x = nextX;
  }
  if (freeSpace(person.x, nextZ, 0.3)) {
    person.moving = person.moving || person.z !== nextZ;
    person.z = nextZ;
  }
  const angle = Math.atan2(xDelta, zDelta) - person.yaw;
  person.yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * 0.38;
  person.running = speed > 3;
}

export function attackPeople(people: Person[], weapon: Weapon, x: number, z: number, yaw: number) {
  'worklet';
  const info = weaponInfo[weapon];
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  let range = info.range;
  for (let distance = 0.6; distance < range; distance += 0.6) {
    if (!freeSpace(x + fx * distance, z + fz * distance, 0.03)) range = distance;
  }
  let hit = false;
  let downed = false;
  let nearest = range;
  let hitYaw = yaw;
  const candidates: number[] = [];
  for (let index = 0; index < people.length; index += 1) {
    const person = people[index];
    if (person.down > 0) continue;
    const dx = person.x - x;
    const dz = person.z - z;
    const distance = Math.hypot(dx, dz);
    if (weapon !== 'fists' && distance < 12) person.flee = Math.max(person.flee, 3.7);
    if (distance > range || distance < 0.01 || (fx * dx + fz * dz) / distance < info.cone) continue;
    let visible = true;
    for (let offset = 0.6; offset < distance && visible; offset += 0.6) {
      visible = freeSpace(x + dx * offset / distance, z + dz * offset / distance, 0.03);
    }
    if (visible) {
      if (weapon === 'scatter') candidates.push(index);
      else if (!hit || distance < nearest) candidates[0] = index;
      hit = true;
      if (distance <= nearest) {
        nearest = distance;
        hitYaw = Math.atan2(dx, dz);
      }
    }
  }
  for (const index of candidates) {
    const person = people[index];
    person.yaw = Math.atan2(x - person.x, z - person.z);
    person.health = Math.max(0, person.health - info.damage);
    if (person.health === 0) {
      person.down = KNOCKDOWN_SECONDS;
      person.recoil = 0;
      person.moving = false;
      downed = true;
    } else {
      person.recoil = weapon === 'fists' ? 0.45 : 0.31;
      person.flee = 4.5;
    }
  }
  return {hit, downed, yaw: hitYaw, range: Math.max(0.5, nearest)};
}

const routes = [
  {left: -126, right: 62, top: -108, bottom: 52},
  {left: -190, right: -66, top: -53, bottom: 57},
  {left: -382, right: 61, top: -217, bottom: 217},
  {left: -253, right: -130, top: 2, bottom: 163},
];
export const TRAFFIC_COUNT = routes.length * 2;
export const TRAFFIC_VARIANTS = ['velocity', 'apex', 'coastline'] as const;

function trafficPose(route: typeof routes[number], distance: number) {
  'worklet';
  const r = 4.2;
  const width = route.right - route.left - 2 * r;
  const depth = route.bottom - route.top - 2 * r;
  const arc = Math.PI * r / 2;
  let along = distance % (2 * (width + depth) + 4 * arc);
  const starts = [route.left + r, route.right, route.right - r, route.left];
  const edges = [route.bottom, route.bottom - r, route.top, route.top + r];
  const runX = [1, 0, -1, 0];
  const runZ = [0, -1, 0, 1];
  for (let side = 0; side < 4; side += 1) {
    const length = side % 2 === 0 ? width : depth;
    const yaw = (side + 1) * Math.PI / 2;
    if (along < length) {
      return {x: starts[side] + runX[side] * along, z: edges[side] + runZ[side] * along, yaw, turning: false};
    }
    along -= length;
    if (along < arc || side === 3) {
      const angle = along / r;
      return {
        x: starts[side] + runX[side] * (length + r * Math.sin(angle)) + runZ[side] * r * (1 - Math.cos(angle)),
        z: edges[side] + runZ[side] * (length + r * Math.sin(angle)) + runX[side] * r * (Math.cos(angle) - 1),
        yaw: yaw + angle,
        turning: true,
      };
    }
    along -= arc;
  }
  return {x: route.left + r, z: route.bottom, yaw: Math.PI / 2, turning: false};
}

export function createTraffic() {
  return Array.from({length: TRAFFIC_COUNT}, (_, index) => {
    const route = routes[Math.floor(index / 2)];
    const distance = (index % 2) * (route.right - route.left + route.bottom - route.top) + 48 + index * 10;
    return {...trafficPose(route, distance), distance, speed: 8 + index % 3 * 1.5};
  });
}

type Traffic = ReturnType<typeof createTraffic>;

export function updateTraffic(traffic: Traffic, dt: number, playerX: number, playerZ: number, parkedX: number, parkedZ: number) {
  'worklet';
  for (let index = 0; index < traffic.length; index += 1) {
    const car = traffic[index];
    const route = routes[Math.floor(index / 2)];
    const look = trafficPose(route, car.distance + 2.3);
    const fx = Math.sin(look.yaw);
    const fz = Math.cos(look.yaw);
    let clearance = 11;
    for (let obstacle = -2; obstacle < traffic.length; obstacle += 1) {
      if (obstacle === index) continue;
      const x = (obstacle === -2 ? playerX : obstacle === -1 ? parkedX : traffic[obstacle].x) - car.x;
      const z = (obstacle === -2 ? playerZ : obstacle === -1 ? parkedZ : traffic[obstacle].z) - car.z;
      const forward = x * fx + z * fz;
      if (forward > 0 && Math.abs(x * fz - z * fx) < 2.1) clearance = Math.min(clearance, forward);
    }
    const target = Math.min(look.turning ? 6.2 : 8 + index % 3 * 1.5, Math.max(0, clearance - 4.2) * 1.4);
    car.speed += (target - car.speed) * Math.min(1, dt * (target < car.speed ? 7 : 2));
    car.distance += car.speed * dt;
    const pose = trafficPose(route, car.distance);
    car.x = pose.x;
    car.z = pose.z;
    const angle = pose.yaw - car.yaw;
    car.yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * Math.min(1, dt * 7);
  }
}
