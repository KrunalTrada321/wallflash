import {indexPositions, nearbyIndices, type SpatialGrid} from './spatialGrid';
import supercars from './supercars.json';
import {pedestrianPose, PEDESTRIAN_COUNT} from './pedestrians';
import {cameraClearance, freeSpace, groundHeight, isInsideGalleria, pointClearOfVehicles, settleAircraft, type TrafficCar, type TrafficPosition} from './simulation';
import {PUBLIC_HELIPAD, type VehicleId} from './campaign';
import {BIKES, isBike} from './bikes';
import bikeTraffic from './bikeTraffic.json';
import signals from './trafficSignals.json';
import {AIRPORT_PLANES} from './airportDistrict';
import {VEHICLES} from './campaign';

export type Weapon = 'fists' | 'gun';
export type StreetAction = {id: number; kind: 'jump' | 'attack' | 'rest'; weapon: Weapon};
export const WEAPONS: readonly Weapon[] = ['fists', 'gun'];
export const KNOCKDOWN_SECONDS = 3.25;
export const COUNTER_LENGTH = 0.56;
export const PUNCH_CONTACT = 0.20;
const COUNTER_IMPACT = COUNTER_LENGTH - PUNCH_CONTACT;
export const weaponInfo = {
  fists: {label: 'Fists', range: 1.45, cone: 0.70, cooldown: COUNTER_LENGTH, damage: 0.60},
  gun: {label: 'AK Rifle', range: 34, cone: 0.992, cooldown: 0.115, damage: 0.48},
};

export function createPeople() {
  return Array.from({length: PEDESTRIAN_COUNT}, (_, index) => ({
    ...pedestrianPose(index, 0), routeTime: 0, defend: 0, windup: 0, recovery: 0, recoil: 0, moving: false, health: 1, down: 0,
    leftPunch: index % 2 === 0, impact: {time: 0, x: 0, z: 0, lift: 0, rise: 0},
  }));
}

type Person = ReturnType<typeof createPeople>[number];

export function updatePerson(person: Person, index: number, dt: number, playerX: number, playerZ: number, onFoot: boolean, worldTime: number,
  mayCounter = false, traffic: readonly TrafficPosition[] = [], personal: TrafficPosition | null = null,
  trafficGrid?: SpatialGrid, vehicleRange = 0) {
  'worklet';
  if (person.child) {
    if (person.running) {
      person.routeTime += dt;
      const play = pedestrianPose(index, person.routeTime);
      person.x = play.x;
      person.z = play.z;
      person.yaw = play.yaw;
      person.moving = true;
    }
    return false;
  }
  const dx = playerX - person.x;
  const dz = playerZ - person.z;
  const distance = Math.hypot(dx, dz);
  const impact = person.impact;
  if (impact.time > 0) {
    if (impact.lift === 0 && impact.rise > 0) person.yaw = Math.atan2(-impact.x, -impact.z);
    impact.time = Math.max(0, impact.time - dt);
    const x = person.x + impact.x * dt;
    const z = person.z + impact.z * dt;
    if (freeSpace(x, person.z, 0.29)) person.x = x;
    if (freeSpace(person.x, z, 0.29)) person.z = z;
    const drag = Math.exp(-(impact.lift > 0 ? 1.6 : 8) * dt);
    impact.x *= drag;
    impact.z *= drag;
    impact.rise -= 17 * dt;
    impact.lift = Math.max(0, impact.lift + impact.rise * dt);
    if (impact.lift === 0 && impact.rise < 0) impact.rise = 0;
    if (impact.lift > 0) impact.time = Math.max(impact.time, dt);
    person.moving = false;
    person.windup = 0;
    person.defend = 0;
    person.down = impact.time > 0 ? KNOCKDOWN_SECONDS : KNOCKDOWN_SECONDS - 0.3;
    return false;
  }
  if (person.health <= 0) {
    person.down = Math.max(0, person.down - dt);
    person.moving = false;
    if (person.down === 0 && distance > 90) {
      const spawn = pedestrianPose(index, worldTime);
      if (Math.hypot(spawn.x - playerX, spawn.z - playerZ) > 60) {
        person.x = spawn.x; person.z = spawn.z; person.yaw = spawn.yaw;
        person.health = 1;
        person.defend = 0;
      }
    }
    return false;
  }
  person.recoil = Math.max(0, person.recoil - dt);
  if (person.recoil > 0) {
    const x = person.x - Math.sin(person.yaw) * dt * 0.85;
    const z = person.z - Math.cos(person.yaw) * dt * 0.85;
    if (freeSpace(x, z, 0.3) && pointClearOfVehicles(x, z, person.x, person.z, traffic, personal,
      trafficGrid ? nearbyIndices(trafficGrid, x, z, vehicleRange) : undefined)) {
      person.x = x;
      person.z = z;
    }
    person.moving = false;
    return false;
  }
  person.defend = Math.max(0, person.defend - dt);
  const fighting = person.defend > 0 && onFoot && distance < 14 && !isInsideGalleria(person.x, person.z);
  if (!fighting) person.windup = 0;
  if (!fighting && distance > 5) person.health = Math.min(1, person.health + dt * 0.15);
  person.recovery = Math.max(0, person.recovery - dt);
  let targetX = person.x;
  let targetZ = person.z;
  let speed = 1.5;
  if (fighting) {
    if (person.windup > 0) {
      person.moving = false;
      person.running = false;
      const before = person.windup;
      person.windup = Math.max(0, before - dt);
      if (person.windup === 0) person.recovery = person.leftPunch ? 0.19 : 0.37;
      return before > COUNTER_IMPACT && person.windup <= COUNTER_IMPACT && mayCounter && distance < 1.5 &&
        (Math.sin(person.yaw) * dx + Math.cos(person.yaw) * dz) / Math.max(0.01, distance) > 0.65 &&
        freeSpace((person.x + playerX) / 2, (person.z + playerZ) / 2, 0.14);
    }
    if (distance <= 1.23) {
      // Circle between strikes so opponents do not stand motionless in melee.
      const side = index % 2 ? 1 : -1;
      const sidestep = person.recovery > 0 && distance > 0.8 ? dt * 1.22 * side / distance : 0;
      const sx = person.x + dz * sidestep;
      const sz = person.z - dx * sidestep;
      person.moving = sidestep !== 0 && freeSpace(sx, sz, 0.3) &&
        pointClearOfVehicles(sx, sz, person.x, person.z, traffic, personal,
          trafficGrid ? nearbyIndices(trafficGrid, sx, sz, vehicleRange) : undefined);
      if (person.moving) { person.x = sx; person.z = sz; }
      person.running = false;
      person.yaw = Math.atan2(dx, dz);
      if (person.recovery === 0 && mayCounter) {
        person.leftPunch = !person.leftPunch;
        person.windup = COUNTER_LENGTH;
      }
      return false;
    }
    targetX += dx * Math.max(0, distance - 1.08) / distance;
    targetZ += dz * Math.max(0, distance - 1.08) / distance;
    speed = 3.2;
  } else if (person.group !== undefined) {
    const spot = pedestrianPose(index, worldTime);
    const toSpotX = spot.x - person.x;
    const toSpotZ = spot.z - person.z;
    if (toSpotX * toSpotX + toSpotZ * toSpotZ < 0.12) {
      person.yaw = spot.yaw;
      person.speaker = spot.speaker;
      person.running = false;
      person.moving = false;
      return false;
    }
    person.speaker = false;
    targetX = spot.x;
    targetZ = spot.z;
  } else if (onFoot && distance < 1.6) {
    const angle = Math.atan2(dx, dz) - person.yaw;
    person.yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * 0.28;
    person.moving = false;
    return false;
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
  if (length < 0.01) return false;
  const move = Math.min(1, dt * speed / length);
  const nextX = person.x + xDelta * move;
  const nextZ = person.z + zDelta * move;
  const nearbyTraffic = trafficGrid
    ? nearbyIndices(trafficGrid, person.x, person.z, vehicleRange + length * move)
    : undefined;
  if (nextX !== person.x && freeSpace(nextX, person.z, 0.3) &&
    pointClearOfVehicles(nextX, person.z, person.x, person.z, traffic, personal, nearbyTraffic)) {
    person.moving = person.x !== nextX;
    person.x = nextX;
  }
  if (nextZ !== person.z && freeSpace(person.x, nextZ, 0.3) &&
    pointClearOfVehicles(person.x, nextZ, person.x, person.z, traffic, personal, nearbyTraffic)) {
    person.moving = person.moving || person.z !== nextZ;
    person.z = nextZ;
  }
  const angle = Math.atan2(xDelta, zDelta) - person.yaw;
  person.yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * 0.38;
  person.running = speed > 3;
  return false;
}

export function attackPeople(people: Person[], weapon: Weapon, x: number, z: number, yaw: number, pitch = 0, height = 0, applyDamage = true) {
  'worklet';
  const info = weaponInfo[weapon];
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const slope = Math.tan(pitch);
  const launchY = groundHeight(x, z) + height + 1.27;
  let range = info.range;
  for (let distance = 0.6; distance < range; distance += 0.6) {
    const xx = x + fx * distance;
    const zz = z + fz * distance;
    const yy = launchY + slope * distance;
    const clear = !isInsideGalleria(xx, zz) && (weapon === 'gun'
      ? yy > groundHeight(xx, zz) + 0.06 && cameraClearance(xx, yy, zz)
      : freeSpace(xx, zz, 0.03));
    if (!clear) { range = distance; break; }
  }
  let hit = false;
  let downed = false;
  let nearest = range;
  let hitYaw = yaw;
  const candidates: number[] = [];
  for (let index = 0; index < people.length; index += 1) {
    const person = people[index];
    if (person.child || person.health <= 0 || person.impact.time > 0 || isInsideGalleria(person.x, person.z)) continue;
    const dx = person.x - x;
    const dz = person.z - z;
    const distance = Math.hypot(dx, dz);
    if (distance > range || distance < 0.01 || (fx * dx + fz * dz) / distance < info.cone) continue;
    const bodyHeight = launchY + slope * distance - groundHeight(person.x, person.z);
    if (weapon === 'gun' && (bodyHeight < 0.32 || bodyHeight > 1.91)) continue;
    if (weapon === 'fists' && Math.abs(bodyHeight - 1.27) > 1.05) continue;
    let visible = true;
    for (let offset = 0.6; offset < distance && visible; offset += 0.6) {
      visible = freeSpace(x + dx * offset / distance, z + dz * offset / distance, 0.03);
    }
    if (visible) {
      if (!hit || distance < nearest) candidates[0] = index;
      hit = true;
      if (distance <= nearest) {
        nearest = distance;
        hitYaw = Math.atan2(dx, dz);
      }
    }
  }
  for (const index of candidates) {
    const person = people[index];
    if (!applyDamage) continue;
    person.yaw = Math.atan2(x - person.x, z - person.z);
    person.health = Math.max(0, person.health - info.damage);
    if (person.health === 0) {
      person.down = KNOCKDOWN_SECONDS;
      person.recoil = 0;
      person.moving = false;
      person.windup = 0;
      person.defend = 0;
      downed = true;
    } else {
      person.recoil = 0.32;
      person.windup = 0;
      person.defend = 9;
    }
  }
  return {hit, downed, yaw: hitYaw, range: Math.max(0.5, nearest)};
}

const TURN_RADIUS = 4.2;
const TURN_LENGTH = Math.PI * TURN_RADIUS / 2;
const RUN_X = [1, 0, -1, 0];
const RUN_Z = [0, -1, 0, 1];
const routes = [
  {left: -126, right: 62, top: -108, bottom: 52},
  {left: -190, right: -66, top: -53, bottom: 57},
  {left: -382, right: 61, top: -217, bottom: 217},
  {left: -253, right: -130, top: 2, bottom: 163},
  {left: -382, right: -258, top: -162, bottom: 109},
  {left: -62, right: 62, top: -162, bottom: -53},
].map(({left, right, top, bottom}) => {
  const lengths = [right - left, bottom - top].map(length => length - 2 * TURN_RADIUS);
  const startsX = [left + TURN_RADIUS, right, right - TURN_RADIUS, left];
  const startsZ = [bottom, bottom - TURN_RADIUS, top, top + TURN_RADIUS];
  let distance = 0;
  const stops = RUN_X.flatMap((fx, side) => {
    const fz = RUN_Z[side];
    const length = lengths[side % 2];
    const stopLines = signals.flatMap(({x, z, group}) => {
      const dx = x - startsX[side], dz = z - startsZ[side];
      const along = dx * fx + dz * fz - 8.5;
      return Math.abs(dx * fz - dz * fx) <= 3.1 && along >= 0 && along < length
        ? [{distance: distance + along, axis: side % 2, group}] : [];
    });
    distance += length + TURN_LENGTH;
    return stopLines;
  });
  return {lengths, startsX, startsZ, distance, stops};
});
const trafficRoutesJson = JSON.stringify(routes);

export function signalGreenAxis(time: number, group: number) {
  'worklet';
  const phase = (time + group * 6) % 24;
  return phase < 10 ? 0 : phase >= 12 && phase < 22 ? 1 : -1;
}

function redStopGap(route: typeof routes[number], distance: number, time: number) {
  'worklet';
  let gap = Infinity;
  const along = distance % route.distance;
  for (const stop of route.stops) {
    const offset = stop.distance - along;
    const remaining = Math.abs(offset) < 0.000001 ? 0 : (offset + route.distance) % route.distance;
    if (remaining < gap && signalGreenAxis(time, stop.group) !== stop.axis) gap = remaining;
  }
  return gap;
}
const PARKED_CARS = [
  {x: -285, z: 112.8, yaw: Math.PI / 2}, {x: 67.8, z: 22, yaw: 0},
];
export const TRAFFIC_COUNT = supercars.length;
const DRIVING_COUNT = TRAFFIC_COUNT - PARKED_CARS.length;
export const PUBLIC_HELICOPTER_INDEX = TRAFFIC_COUNT;
export const FIRST_PUBLIC_BIKE_INDEX = PUBLIC_HELICOPTER_INDEX + 1;
export const FIRST_PUBLIC_PLANE_INDEX = FIRST_PUBLIC_BIKE_INDEX + bikeTraffic.length;
export const TRAFFIC_ENTITY_COUNT = FIRST_PUBLIC_PLANE_INDEX + AIRPORT_PLANES.length;
// Keep the shorter Marina and Market loops light and put more cars on the outer loops.
const CAR_ROUTES = [0, 1, 2, 4, 5, 3, 2, 3, 5, 4, 1, 4, 5, 0, 3, 2, 2, 4];
const carStarts = CAR_ROUTES.map((route, index) => {
  const count = CAR_ROUTES.filter(other => other === route).length;
  const slot = CAR_ROUTES.slice(0, index).filter(other => other === route).length;
  return 48 + slot * routes[route].distance / count;
});

function trafficPose(route: typeof routes[number], distance: number) {
  'worklet';
  const r = TURN_RADIUS;
  let along = distance % route.distance;
  for (let side = 0; side < 4; side += 1) {
    const length = route.lengths[side % 2];
    const yaw = (side + 1) * Math.PI / 2;
    if (along < length) {
      return {x: route.startsX[side] + RUN_X[side] * along, z: route.startsZ[side] + RUN_Z[side] * along, yaw, turning: false};
    }
    along -= length;
    if (along < TURN_LENGTH || side === 3) {
      const angle = along / r;
      return {
        x: route.startsX[side] + RUN_X[side] * (length + r * Math.sin(angle)) + RUN_Z[side] * r * (1 - Math.cos(angle)),
        z: route.startsZ[side] + RUN_Z[side] * (length + r * Math.sin(angle)) + RUN_X[side] * r * (Math.cos(angle) - 1),
        yaw: yaw + angle,
        turning: true,
      };
    }
    along -= TURN_LENGTH;
  }
  return {x: route.startsX[0], z: route.startsZ[0], yaw: Math.PI / 2, turning: false};
}

export function createTraffic() {
  return Array.from({length: TRAFFIC_ENTITY_COUNT}, (_, index): TrafficCar & {distance: number; route: number; lean?: number; stopGap?: number} => {
    if (index === PUBLIC_HELICOPTER_INDEX) {
      return {...PUBLIC_HELIPAD, name: 'Flight Trainer', vehicle: 'helicopter', state: 'parked', speed: 0, distance: 0, route: -1};
    }
    if (index >= FIRST_PUBLIC_PLANE_INDEX) {
      const {vehicle, x, z, yaw, length} = AIRPORT_PLANES[index - FIRST_PUBLIC_PLANE_INDEX];
      return {x, z, yaw, vehicle, name: VEHICLES[vehicle].name, length, state: 'parked', speed: 0, distance: 0, route: -1};
    }
    if (index >= FIRST_PUBLIC_BIKE_INDEX) {
      const {vehicle, x, z, yaw, route, distance} = bikeTraffic[index - FIRST_PUBLIC_BIKE_INDEX];
      if (!isBike(vehicle)) throw new Error('Unknown public bike ' + vehicle);
      const spec = BIKES[vehicle];
      const pose = route < 0 ? {x, z, yaw} : trafficPose(routes[route], distance);
      return {...pose, vehicle, route, distance, name: spec.name, length: spec.length, topSpeed: spec.speed,
        state: route < 0 ? 'parked' : 'moving', speed: route < 0 ? 0 : 10};
    }
    const spec = supercars[index];
    const vehicle: VehicleId = spec.family === 'track' || spec.family === 'prototype' ? 'apex' : 'touring';
    const model = {vehicle, name: spec.name, topSpeed: spec.speed, grip: spec.grip, length: spec.length};
    if (index >= DRIVING_COUNT) {
      const spot = PARKED_CARS[index - DRIVING_COUNT];
      return {...model, ...spot, state: 'parked', speed: 0, distance: 0, route: -1};
    }
    const routeIndex = CAR_ROUTES[index % CAR_ROUTES.length];
    const route = routes[routeIndex];
    const distance = carStarts[index % carStarts.length] + Math.floor(index / carStarts.length) * 12;
    return {...model, ...trafficPose(route, distance), distance, route: routeIndex,
      state: 'moving', speed: 8 + index % 3 * 1.5};
  });
}

type Traffic = ReturnType<typeof createTraffic>;

export function updateTraffic(traffic: Traffic, dt: number, playerX: number, playerZ: number, parkedX: number, parkedZ: number,
  walking: boolean, crossing?: {x: number; z: number}, people: readonly Person[] = [], time = 0, peopleGrid?: SpatialGrid) {
  'worklet';
  const runtime = globalThis as typeof globalThis & {openCityTrafficRoutes?: typeof routes};
  const localRoutes = runtime.openCityTrafficRoutes ??= JSON.parse(trafficRoutesJson) as typeof routes;
  if (peopleGrid) indexPositions(peopleGrid, people);
  for (let index = 0; index < traffic.length; index += 1) {
    const car = traffic[index];
    if (index >= FIRST_PUBLIC_PLANE_INDEX && car.state !== 'claimed') {
      const slot = index - FIRST_PUBLIC_PLANE_INDEX;
      const home = AIRPORT_PLANES[slot];
      const duration = 32;
      const window = (time + slot * 42) % 126;
      if (car.state === 'parked' && time > 12 && window < 1 &&
        Math.hypot(playerX - home.x, playerZ - home.z) > 30 &&
        Math.hypot(car.x - home.x, car.z - home.z) < 1) {
        car.state = 'moving';
        car.distance = 0;
      }
      if (car.state === 'moving') {
        car.distance = Math.min(duration, car.distance + dt);
        const phase = car.distance / duration * Math.PI * 2;
        const side = slot === 1 ? 1 : -1;
        car.x = home.x + side * (1 - Math.cos(phase)) * 29;
        car.z = home.z + Math.sin(phase) * 82;
        car.yaw = Math.atan2(side * 29 * Math.sin(phase), 82 * Math.cos(phase));
        car.altitude = (1 - Math.cos(phase)) * (26 + slot * 6);
        if (car.distance === duration) {
          Object.assign(car, {x: home.x, z: home.z, yaw: home.yaw, altitude: 0, state: 'parked'});
        }
        continue;
      }
    }
    if (index === PUBLIC_HELICOPTER_INDEX && car.state === 'parked' && (car.altitude ?? 0) > 0) {
      car.altitude = settleAircraft(car.x, car.z, car.altitude!, dt);
    }
    if (index === PUBLIC_HELICOPTER_INDEX && car.state === 'parked' &&
      Math.hypot(car.x - PUBLIC_HELIPAD.x, car.z - PUBLIC_HELIPAD.z) > 12) {
      const playerDistance = Math.hypot(playerX - car.x, playerZ - car.z);
      const padDistance = Math.hypot(playerX - PUBLIC_HELIPAD.x, playerZ - PUBLIC_HELIPAD.z);
      if (playerDistance > 115 && padDistance > 115 || walking && padDistance < 11 && playerDistance > 18) {
        car.x = PUBLIC_HELIPAD.x;
        car.z = PUBLIC_HELIPAD.z;
        car.yaw = PUBLIC_HELIPAD.yaw;
        car.altitude = 0;
      }
    }
    if (index >= FIRST_PUBLIC_BIKE_INDEX && car.state === 'parked' && car.route < 0) {
      const home = index >= FIRST_PUBLIC_PLANE_INDEX ? AIRPORT_PLANES[index - FIRST_PUBLIC_PLANE_INDEX] : bikeTraffic[index - FIRST_PUBLIC_BIKE_INDEX];
      const moved = Math.hypot(car.x - home.x, car.z - home.z) > 12;
      if (moved && Math.hypot(car.x - playerX, car.z - playerZ) > 105 &&
        Math.hypot(home.x - playerX, home.z - playerZ) > 32) {
        car.x = home.x;
        car.z = home.z;
        car.yaw = home.yaw;
      }
    }
    if (car.state === 'claimed' || car.route < 0) continue;
    const route = localRoutes[car.route];
    if (car.state === 'parked') {
      const pose = trafficPose(route, car.distance);
      if (Math.hypot(car.x - playerX, car.z - playerZ) > 105 && Math.hypot(pose.x - playerX, pose.z - playerZ) > 105) {
        Object.assign(car, pose, {state: 'moving'});
      }
      continue;
    }
    const look = trafficPose(route, car.distance + 2.3);
    const fx = Math.sin(look.yaw);
    const fz = Math.cos(look.yaw);
    let clearance = 11;
    if (crossing) {
      const dx = crossing.x - car.x;
      const dz = crossing.z - car.z;
      const ahead = dx * fx + dz * fz;
      if (ahead > 0 && Math.abs(dx * fz - dz * fx) < 2.9) clearance = Math.min(clearance, ahead);
    }
    const nearbyPeople = peopleGrid ? nearbyIndices(peopleGrid, car.x, car.z, 14) : undefined;
    const candidateCount = nearbyPeople ? nearbyPeople.length : people.length;
    for (let candidate = 0; candidate < candidateCount; candidate += 1) {
      const person = people[nearbyPeople ? nearbyPeople[candidate] : candidate];
      if (person.health <= 0 || Math.abs(person.x - car.x) > 14 || Math.abs(person.z - car.z) > 14) continue;
      const px = person.x - car.x; const pz = person.z - car.z;
      const ahead = px * fx + pz * fz;
      if (ahead > 0 && Math.abs(px * fz - pz * fx) < 1.6) clearance = Math.min(clearance, ahead);
    }
    for (let obstacle = -2; obstacle < traffic.length; obstacle += 1) {
      if (obstacle === index || obstacle >= 0 &&
        (traffic[obstacle].state === 'claimed' || (traffic[obstacle].altitude ?? 0) > 3)) continue;
      const x = (obstacle === -2 ? playerX : obstacle === -1 ? parkedX : traffic[obstacle].x) - car.x;
      const z = (obstacle === -2 ? playerZ : obstacle === -1 ? parkedZ : traffic[obstacle].z) - car.z;
      // An obstacle outside this box cannot be within 11 m ahead and 2.1 m across.
      if (Math.abs(x) >= 12 || Math.abs(z) >= 12) continue;
      const forward = x * fx + z * fz;
      if (forward > 0 && Math.abs(x * fz - z * fx) < 2.1) clearance = Math.min(clearance, forward);
    }
    const atDoor = walking && (playerX - car.x) ** 2 + (playerZ - car.z) ** 2 < 7.2 ** 2;
    const bike = index >= FIRST_PUBLIC_BIKE_INDEX;
    const cruiseSpeed = bike ? 12 : 8 + index % 3 * 1.5;
    const gap = redStopGap(route, car.distance, time);
    const target = atDoor ? 0 : Math.min(look.turning ? 6.2 : cruiseSpeed,
      Math.max(0, clearance - 4.2) * 1.4, Math.sqrt(8 * gap));
    car.speed += (target - car.speed) * Math.min(1, dt * (target < car.speed ? 7 : 2));
    const travel = Math.min(gap, car.speed * dt);
    car.distance += travel;
    if (travel >= gap) car.speed = 0;
    car.stopGap = Number.isFinite(gap) ? Math.max(0, gap - travel) : undefined;
    const pose = trafficPose(route, car.distance);
    car.x = pose.x;
    car.z = pose.z;
    const angle = pose.yaw - car.yaw;
    const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
    car.yaw += turn * Math.min(1, dt * 7);
    if (bike) {
      const targetLean = Math.max(-0.38, Math.min(0.38, -turn * Math.min(1, car.speed / 5)));
      const lean = car.lean ?? 0;
      car.lean = lean + (targetLean - lean) * Math.min(1, dt * 7);
    }
  }
}
