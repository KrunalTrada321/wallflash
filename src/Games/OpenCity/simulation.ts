import city from './waterfront.json';
import {stuntHeight} from './drivingTerrain';
import highlands from './highlands.json';
import expansion from './expansion.json';
import {BIKES, isBike} from './bikes';
import type {SavedLocation} from './progress';
import {AIR_PADS, CAMPAIGN, isIsland, LANDING_PADS, VEHICLES, WATER_DOCKS, vehicleLength, type MissionId, type Parking, type VehicleId} from './campaign';
import {districtMall, districtMallWall, insideDistrictMall, isPlane, onAirportRunway, PLANE_SPECS} from './airportDistrict';

export const DELIVERY_SECONDS = 90;
export const SIMULATION_STEP = 1 / 60;
export const NITRO_DURATION = 4;
const NITRO_TICKS = NITRO_DURATION / SIMULATION_STEP;
export const DELIVERY_REWARD = 120;
export const HARBOR_REWARD = 180;
export const BASE_SPEED = 42;
export const MAX_ENGINE_LEVEL = 3;
const HALF_PI = Math.PI / 2;
const HERO_RADIUS = 0.35;
const CAR_RADIUS = 1.2;
const WALK_SPEED = 2.25;
const RUN_SPEED = 6.2;
const COLLISION_CELL = 32;
const collisionGrid: Record<number, Record<number, typeof city.buildings>> = {};
const noBuildings: typeof city.buildings = [];
for (let index = 0; index < city.buildings.length; index += 3) {
  const building = city.buildings[index];
  const minX = Math.floor((building.x - building.width / 2 - 1.25) / COLLISION_CELL);
  const maxX = Math.floor((building.x + building.width / 2 + 1.25) / COLLISION_CELL);
  const minZ = Math.floor((building.z - building.depth / 2 - 1.25) / COLLISION_CELL);
  const maxZ = Math.floor((building.z + building.depth / 2 + 1.25) / COLLISION_CELL);
  for (let x = minX; x <= maxX; x += 1) {
    const column = collisionGrid[x] ??= {};
    for (let z = minZ; z <= maxZ; z += 1) {
      (column[z] ??= []).push(building);
    }
  }
}

const collisionGridJson = JSON.stringify(collisionGrid);

function nearbyBuildings(x: number, z: number) {
  'worklet';
  // Keep hot collision lookups on plain objects in the calling JS runtime.
  const runtime = globalThis as typeof globalThis & {openCityCollisionGrid?: typeof collisionGrid};
  const grid = runtime.openCityCollisionGrid ??= JSON.parse(collisionGridJson) as typeof collisionGrid;
  return grid[Math.floor(x / COLLISION_CELL)]?.[Math.floor(z / COLLISION_CELL)] ?? noBuildings;
}

export type MissionStatus = 'ready' | 'running' | 'delivered' | 'expired';
export type HarborStage = 'pickup' | 'drive' | 'handoff' | 'complete';
export type HarborAction = 'pickup' | 'handoff' | 'none';
const harbor = city.harbor;
const {east: cityEast, north: cityNorth, south: citySouth} = city.bounds;
const {westLimit, eastLimit} = expansion;
const {west: northGroundWest, east: northGroundEast, north: northGroundNorth, south: northGroundSouth} = expansion.northGround;
const {west: highlandWest, north: highlandNorth, step: highlandStep} = highlands;
const waterSurface = city.water.surface;
type GroundTerrain = {heights: typeof highlands.heights; beach: typeof city.coast.beach; districts: typeof city.districts};
const groundTerrainJson = JSON.stringify({heights: highlands.heights, beach: city.coast.beach, districts: city.districts} satisfies GroundTerrain);

type PersonalVehicle = Parking & {vehicle: VehicleId; altitude?: number};
const roadPickups: Parking[] = [
  {...city.parking, yaw: HALF_PI}, {...city.harbor.bay, yaw: 0},
  {x: 77, z: 55, yaw: 0}, {x: -72, z: 55, yaw: HALF_PI},
  ...city.streetsX.flatMap(x => city.streetsZ.map(z => ({x: x + 2.8, z: z + 11, yaw: 0}))),
  ...city.streetsX.flatMap(x => city.streetsZ.slice(1).flatMap((end, index) => {
    const start = city.streetsZ[index];
    return [0.3, 0.55, 0.8].map(fraction => ({x: x + 2.8, z: start + (end - start) * fraction, yaw: 0}));
  })),
  ...city.streetsZ.flatMap(z => city.streetsX.slice(1).flatMap((end, index) => {
    const start = city.streetsX[index];
    return [0.25, 0.5, 0.75].map(fraction => ({x: start + (end - start) * fraction, z: z + 2.8, yaw: HALF_PI}));
  })),
  ...[city.coast.road, ...highlands.roads.map(road => road.points), ...expansion.roads.map(road => road.points)].flatMap(points =>
    points.flatMap((point, index) => {
      if (index % (points.length < 20 ? 1 : 4) !== 0 || index === points.length - 1) return [];
      const next = points[index + 1];
      const yaw = Math.atan2(next.x - point.x, next.z - point.z);
      return [{x: point.x + Math.cos(yaw) * 2.6, z: point.z - Math.sin(yaw) * 2.6, yaw}];
    })),
];

export function createWorld(harborStage: HarborStage = 'pickup', pickup: PersonalVehicle | null = null) {
  const resumeAtMall = harborStage === 'handoff';
  const heading = resumeAtMall ? 0 : HALF_PI;
  return {
    walking: true,
    mallLevel: 0,
    escalator: 0,
    heroX: resumeAtMall ? harbor.entrance.x : city.spawn.x,
    heroZ: resumeAtMall ? harbor.entrance.z - 2 : city.spawn.z,
    heroYaw: heading,
    heroPace: 0,
    lift: 0,
    verticalSpeed: 0,
    leapYaw: heading,
    leapSpeed: 0,
    swimming: false,
    swimX: 0,
    swimZ: 0,
    stride: 0,
    gait: 0,
    steps: 0,
    carX: pickup ? pickup.x : resumeAtMall ? harbor.bay.x : city.parking.x,
    carZ: pickup ? pickup.z : resumeAtMall ? harbor.bay.z : city.parking.z,
    carYaw: pickup ? pickup.yaw : heading,
    vehicle: pickup ? pickup.vehicle : 'ferrari' as VehicleId,
    altitude: 0,
    roadY: groundHeight(pickup ? pickup.x : resumeAtMall ? harbor.bay.x : city.parking.x,
      pickup ? pickup.z : resumeAtMall ? harbor.bay.z : city.parking.z),
    roadVelocityY: 0,
    roadAirborne: false,
    roadFlightYaw: heading,
    roadPitch: 0,
    roadSuspension: 0,
    roadSuspensionSpeed: 0,
    roadSafe: {...city.parking, yaw: HALF_PI},
    roadRecoveries: 0,
    loanerReturn: null as PersonalVehicle | null,
    trafficReturn: null as PersonalVehicle | null,
    trafficSeat: -1,
    roadTopSpeed: 0,
    roadGrip: 1,
    roadLength: vehicleLength(pickup ? pickup.vehicle : 'ferrari'),
    speed: 0,
    steering: 0,
    bikeCharge: 1,
    nitro: 1,
    boosting: false,
    boostTicks: 0,
    sprinting: false,
    moveYaw: heading,
    reverseHold: 0,
    exitRequested: false,
    exitBlocked: false,
    walkingYaw: heading,
    attempt: 0,
    mission: 'ready' as MissionStatus,
    missionId: null as MissionId | null,
    checkpoint: 0,
    remaining: DELIVERY_SECONDS,
    harborStage,
  };
}

export type World = ReturnType<typeof createWorld>;

export function isInsideGalleria(x: number, z: number) {
  'worklet';
  const {west, east, north, south} = harbor.mall;
  return x > west && x < east && z > north && z < south;
}

export function galleriaHeight(x: number, z: number) {
  'worklet';
  if (!isInsideGalleria(x, z)) return 0;
  const ramp = harbor.ramp;
  if (z >= ramp.south) return ramp.rise;
  if (x >= ramp.west && x <= ramp.east && z > ramp.north) {
    return ramp.rise * (z - ramp.north) / (ramp.south - ramp.north);
  }
  return 0;
}

export function galleriaActivity(world: World) {
  'worklet';
  if (world.walking && insideDistrictMall(world.heroX, world.heroZ) && !world.escalator) {
    const {boutique, food, arcade, lounge} = districtMall;
    if (world.mallLevel === boutique.level && Math.hypot(world.heroX - boutique.x, world.heroZ - boutique.z) < 3.5) return 'boutique';
    if (world.mallLevel === food.level && Math.hypot(world.heroX - food.x, world.heroZ - food.z) < 3.5) return 'cafe';
    if (world.mallLevel === arcade.level && Math.hypot(world.heroX - arcade.x, world.heroZ - arcade.z) < 3.5) return 'arcade';
    if (world.mallLevel === lounge.level && Math.hypot(world.heroX - lounge.x, world.heroZ - lounge.z) < 3.5) return 'cafe';
  }
  if (!world.walking || world.swimming || world.lift > 0.4 || !isInsideGalleria(world.heroX, world.heroZ) ||
    galleriaHeight(world.heroX, world.heroZ) > 0.6) return '';
  for (const venue of harbor.activities) {
    if (Math.hypot(world.heroX - venue.x, world.heroZ - venue.z) < 2.0) return venue.id;
  }
  return '';
}

export function harborAction(world: World): HarborAction {
  'worklet';
  if (!world.walking || world.swimming || world.lift > 0.3) return 'none';
  const pickup = world.harborStage === 'pickup';
  if (pickup && world.missionId !== 'handoff') return 'none';
  if (world.harborStage === 'complete') return 'none';
  if (!pickup && world.harborStage !== 'handoff') return 'none';
  const point = pickup ? harbor.dispatch : harbor.counter;
  if (!pickup && galleriaHeight(world.heroX, world.heroZ) > 0.5) return 'none';
  return Math.hypot(world.heroX - point.x, world.heroZ - point.z) <= 2.6 ? pickup ? 'pickup' : 'handoff' : 'none';
}

export function interactHarbor(world: World) {
  'worklet';
  const action = harborAction(world);
  if (action === 'pickup') world.harborStage = 'drive';
  else if (action === 'handoff') {
    world.harborStage = 'complete';
    if (world.missionId === 'handoff') world.mission = 'delivered';
  }
}

export function northEdge(x: number, radius = 0) {
  'worklet';
  return x - radius >= northGroundWest && x + radius <= northGroundEast ? northGroundNorth : cityNorth;
}

export function freeSpace(x: number, z: number, radius: number, allowWater = false) {
  'worklet';
  if (x - radius < westLimit + 1 || x + radius > eastLimit
    || z - radius < northEdge(x, radius) + 1 || z + radius > citySouth - 1) {
    return false;
  }
  if (districtMallWall(x, z)) return false;
  if (!allowWater && x + radius > cityEast &&
    (!isIsland(x + radius, z - radius) || !isIsland(x + radius, z + radius) ||
      x - radius > cityEast && (!isIsland(x - radius, z - radius) || !isIsland(x - radius, z + radius)))) return false;
  const buildings = nearbyBuildings(x, z);
  for (const building of buildings) {
    if (
      Math.abs(x - building.x) < building.width / 2 + radius &&
      Math.abs(z - building.z) < building.depth / 2 + radius
    ) {
      return false;
    }
  }
  if ((x - 28) ** 2 + (z - 29) ** 2 < (3.75 + radius) ** 2) {
    return false;
  }
  if (z > 61 && z < 67 && x > -49 && x < -41 || z > -51 && z < -24 && x > 7 && x < 56) {
    for (const barrier of harbor.barriers) {
      if (Math.abs(x - barrier.x) < barrier.width / 2 + radius &&
        Math.abs(z - barrier.z) < barrier.depth / 2 + radius) return false;
    }
  }
  return true;
}

function baseGroundHeight(x: number, z: number) {
  'worklet';
  if (isIsland(x, z)) return 0.18;
  if (x > cityEast) return waterSurface - 1.0;
  if (z < northGroundSouth) return 0;
  if (isInsideGalleria(x, z)) return 0.18 + galleriaHeight(x, z);
  // Camera, traffic, and pedestrian height queries reuse plain data in the render runtime.
  const runtime = globalThis as typeof globalThis & {openCityGroundTerrain?: GroundTerrain};
  const {heights, beach, districts} = runtime.openCityGroundTerrain ??= JSON.parse(groundTerrainJson) as GroundTerrain;
  const column = (x - highlandWest) / highlandStep;
  const row = (z - highlandNorth) / highlandStep;
  const i = Math.floor(column);
  const j = Math.floor(row);
  const near = heights[j];
  const far = heights[j + 1];
  if (near && far && i >= 0 && i + 1 < near.length) {
    const u = column - i;
    const v = row - j;
    return u + v <= 1
      ? near[i] + u * (near[i + 1] - near[i]) + v * (far[i] - near[i])
      : far[i + 1] + (1 - u) * (far[i] - far[i + 1]) + (1 - v) * (near[i + 1] - far[i + 1]);
  }
  if (x >= beach.west && z >= beach.north && z <= beach.south) return 0.012;
  for (const district of districts) {
    if (x >= district.minX && x <= district.maxX && z >= district.minZ && z <= district.maxZ) {
      return 0.18;
    }
  }
  return x > 71 ? 0.18 : 0;
}

// Worklet closures capture helpers when the module initializes.
export function groundHeight(x: number, z: number) {
  'worklet';
  return baseGroundHeight(x, z) + stuntHeight(x, z);
}

export type TrafficPosition = {x: number; z: number; yaw?: number; length?: number; altitude?: number; state?: 'moving' | 'parked' | 'claimed'};
type PersonPosition = {x: number; z: number; health: number; child?: boolean;
  impact?: {time: number; x: number; z: number; lift: number; rise: number}};

export type TrafficCar = TrafficPosition & {
  yaw: number;
  speed: number;
  vehicle: VehicleId;
  name: string;
  state: 'moving' | 'parked' | 'claimed';
  topSpeed?: number;
  grip?: number;
  length?: number;
};

function carFits(x: number, z: number, yaw: number, traffic: readonly TrafficPosition[], parked?: TrafficPosition | null, length = 4.56, people: readonly PersonPosition[] = [], canKnockBack = false, from?: Parking) {
  'worklet';
  const radius = length < 3 ? 0.48 : CAR_RADIUS;
  const endOffset = length / 2 - radius;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const dx = sin * endOffset;
  const dz = cos * endOffset;
  if (isInsideGalleria(x, z) || isInsideGalleria(x + dx, z + dz) || isInsideGalleria(x - dx, z - dz) ||
    insideDistrictMall(x, z) || insideDistrictMall(x + dx, z + dz) || insideDistrictMall(x - dx, z - dz)) return false;
  if (!freeSpace(x + dx, z + dz, radius) || !freeSpace(x - dx, z - dz, radius)) return false;
  const limit = 2.2 * 2.2;
  for (let index = -1; index < traffic.length; index += 1) {
    const car = index < 0 ? parked : traffic[index];
    if (!car) continue;
    if (car.state === 'claimed' || (car.altitude ?? 0) > 3) continue;
    const xx = x - car.x;
    const zz = z - car.z;
    if (Math.abs(xx) > 2.2 + endOffset || Math.abs(zz) > 2.2 + endOffset) continue;
    const along = xx * sin + zz * cos;
    const distance = (xx * cos - zz * sin) ** 2 + Math.max(0, Math.abs(along) - endOffset) ** 2;
    if (distance >= limit) continue;
    if (!from) return false;
    const oldX = from.x - car.x, oldZ = from.z - car.z;
    const oldSin = Math.sin(from.yaw), oldCos = Math.cos(from.yaw);
    const oldAlong = oldX * oldSin + oldZ * oldCos;
    const before = (oldX * oldCos - oldZ * oldSin) ** 2 + Math.max(0, Math.abs(oldAlong) - endOffset) ** 2;
    // A traffic car can drift into a stopped player between simulation steps.
    if (before >= limit || distance < before ||
      distance === before && xx * xx + zz * zz <= oldX * oldX + oldZ * oldZ) return false;
  }
  for (const person of people) {
    if (person.health <= 0 || person.impact?.time || canKnockBack && person.impact && !person.child ||
      Math.abs(person.x - x) > length + 2 || Math.abs(person.z - z) > length + 2) continue;
    const px = person.x - x; const pz = person.z - z;
    const along = (sin * px + cos * pz) / (length / 2 + 0.35);
    const side = (cos * px - sin * pz) / (radius + 0.35);
    if (Math.abs(along) >= 1 || Math.abs(side) >= 1) continue;
    if (!from) return false;
    const ox = person.x - from.x, oz = person.z - from.z;
    const oldSin = Math.sin(from.yaw), oldCos = Math.cos(from.yaw);
    const oldAlong = (oldSin * ox + oldCos * oz) / (length / 2 + 0.35);
    const oldSide = (oldCos * ox - oldSin * oz) / (radius + 0.35);
    if (Math.abs(oldAlong) >= 1 || Math.abs(oldSide) >= 1 ||
      along * along + side * side <= oldAlong * oldAlong + oldSide * oldSide) return false;
  }
  return true;
}

export function pointClearOfVehicles(x: number, z: number, oldX: number, oldZ: number,
  traffic: readonly TrafficPosition[], personal: TrafficPosition | null, nearby?: readonly number[]) {
  'worklet';
  const count = nearby ? nearby.length : traffic.length;
  for (let i = -1; i < count; i += 1) {
    const car = i < 0 ? personal : traffic[nearby ? nearby[i] : i];
    if (!car || car.state === 'claimed' || (car.altitude ?? 0) > 3) continue;
    const dx = x - car.x; const dz = z - car.z;
    const halfLength = (car.length ?? 4.56) / 2 + 0.35;
    if (Math.abs(dx) > halfLength + 1.5 || Math.abs(dz) > halfLength + 1.5) continue;
    const yaw = car.yaw ?? 0;
    const sin = Math.sin(yaw); const cos = Math.cos(yaw);
    const along = Math.abs(sin * dx + cos * dz) / halfLength;
    const side = Math.abs(cos * dx - sin * dz) / 1.31;
    if (along < 1 && side < 1) {
      const ox = oldX - car.x; const oz = oldZ - car.z;
      const before = Math.max(Math.abs(sin * ox + cos * oz) / halfLength, Math.abs(cos * ox - sin * oz) / 1.31);
      // Permit someone already intersecting a car to move out of it.
      if (before >= 1 || Math.max(along, side) <= before) return false;
    }
  }
  return true;
}

function roofLift(x: number, z: number, elevation: number) {
  'worklet';
  const ground = groundHeight(x, z);
  let roof = ground;
  for (const building of nearbyBuildings(x, z)) {
    const top = building.height + 0.33;
    if (top <= elevation + 0.06 && Math.abs(x - building.x) <= building.width / 2 &&
      Math.abs(z - building.z) <= building.depth / 2) roof = Math.max(roof, top);
  }
  const mallRoof = 7.14;
  if (mallRoof <= elevation + 0.06 && isInsideGalleria(x, z)) roof = Math.max(roof, mallRoof);
  const skylineRoof = districtMall.floorHeight * districtMall.floors + 0.58;
  if (skylineRoof <= elevation + 0.06 && insideDistrictMall(x, z)) roof = Math.max(roof, skylineRoof);
  return roof - ground;
}

export function settleAircraft(x: number, z: number, altitude: number, dt: number) {
  'worklet';
  const ground = groundHeight(x, z);
  const base = Math.max(0.18, ground);
  const landing = Math.max(0, ground + roofLift(x, z, base + altitude) - base);
  return Math.max(landing, altitude - 5.5 * dt);
}

function roadSupport(x: number, z: number, yaw: number, length: number, elevation = -Infinity) {
  'worklet';
  const axle = Math.min(1.45, length * 0.28);
  const dx = Math.sin(yaw) * axle, dz = Math.cos(yaw) * axle;
  const ground = groundHeight(x, z);
  const roof = Number.isFinite(elevation) ? ground + roofLift(x, z, elevation) : ground;
  return Math.max(roof, (groundHeight(x + dx, z + dz) + groundHeight(x - dx, z - dz)) * 0.5);
}

function resetRoadMotion(world: World) {
  'worklet';
  world.roadY = roadSupport(world.carX, world.carZ, world.carYaw, world.roadLength);
  world.roadVelocityY = 0;
  world.roadAirborne = false;
  world.roadPitch = 0;
  world.roadSuspension = 0;
  world.roadSuspensionSpeed = 0;
  if (VEHICLES[world.vehicle].mode === 'road') {
    world.roadSafe = {x: world.carX, z: world.carZ, yaw: world.carYaw};
  }
}

export function restoreLocation(world: World, location: SavedLocation, allowVehicle: boolean) {
  'worklet';
  if (location.walking && location.altitude < districtMall.floors * districtMall.floorHeight &&
    insideDistrictMall(location.x, location.z)) {
    const {escalators, floors, floorHeight} = districtMall;
    world.mallLevel = Math.max(0, Math.min(floors - 1, Math.round(location.altitude / floorHeight)));
    world.heroX = location.x;
    world.heroZ = world.mallLevel > 0 && location.x > escalators.upX - 1.8 && location.x < escalators.downX + 1.8 &&
      location.z > escalators.north && location.z < escalators.south ? escalators.south + 1.2 : location.z;
    world.heroYaw = world.walkingYaw = world.moveYaw = location.yaw;
    world.lift = world.mallLevel * floorHeight;
    world.walking = true;
    return true;
  }
  if (!location.walking && allowVehicle && (VEHICLES[location.vehicle].mode !== 'air' || location.altitude <= 62)) {
    if (VEHICLES[location.vehicle].mode === 'road' && !carFits(location.x, location.z, location.yaw, [], null, vehicleLength(location.vehicle))) return false;
    world.vehicle = location.vehicle;
    world.roadLength = vehicleLength(location.vehicle);
    world.carX = location.x; world.carZ = location.z; world.carYaw = location.yaw;
    resetRoadMotion(world);
    world.altitude = VEHICLES[location.vehicle].mode === 'air' ? location.altitude : 0;
    world.walking = false;
    world.speed = 0;
    return true;
  }
  const rooftop = location.walking && location.altitude > 1 ?
    roofLift(location.x, location.z, groundHeight(location.x, location.z) + location.altitude) : 0;
  if (!location.walking || (!rooftop && !freeSpace(location.x, location.z, HERO_RADIUS, true))) return false;
  if (!rooftop && !pointClearOfVehicles(location.x, location.z, location.x, location.z, [],
    {x: world.carX, z: world.carZ, yaw: world.carYaw, length: world.roadLength})) return false;
  world.heroX = location.x; world.heroZ = location.z;
  world.heroYaw = location.yaw; world.walkingYaw = location.yaw; world.moveYaw = location.yaw;
  world.walking = true;
  world.swimming = location.x > city.bounds.east && !isIsland(location.x, location.z);
  world.lift = world.swimming ? 0.42 : rooftop;
  world.verticalSpeed = 0;
  return true;
}

export function cameraClearance(x: number, y: number, z: number) {
  'worklet';
  if (y < districtMall.floors * districtMall.floorHeight + 0.6 && districtMallWall(x, z, y >= districtMall.floorHeight)) return false;
  if (z >= highlands.north && y < groundHeight(x, z) + 0.25) return false;
  const buildings = nearbyBuildings(x, z);
  for (const building of buildings) {
    if (
      y < building.height + 0.6 &&
      Math.abs(x - building.x) < building.width / 2 + 0.6 &&
      Math.abs(z - building.z) < building.depth / 2 + 0.6
    ) {
      return false;
    }
  }
  if (x > 7 && x < 56 && z > -50 && z < -24) {
    for (const barrier of harbor.barriers) {
      if (y < barrier.height + 0.25 && Math.abs(x - barrier.x) < barrier.width / 2 + 0.22 &&
        Math.abs(z - barrier.z) < barrier.depth / 2 + 0.22) return false;
    }
  }
  return true;
}

function heroFits(world: World, x: number, z: number, traffic: readonly TrafficPosition[] = []) {
  'worklet';
  if (insideDistrictMall(world.heroX, world.heroZ) && world.lift <= districtMall.floors * districtMall.floorHeight) {
    if (districtMallWall(x, z, world.mallLevel > 0) || (world.mallLevel > 0 && !insideDistrictMall(x, z))) return false;
    const stairs = districtMall.escalators;
    return world.mallLevel === 0 || x <= stairs.upX - 1.8 || x >= stairs.downX + 1.8 ||
      z <= stairs.north || z >= stairs.south;
  }
  if ((x > city.bounds.east) !== world.swimming && world.lift < 0.9 &&
    !isIsland(x, z) && !isIsland(world.heroX, world.heroZ)) {
    let waterAccess = z >= city.coast.beach.north && z <= city.coast.beach.south;
    for (const access of city.water.accessZ) {
      if (Math.abs(z - access) < 4.5) waterAccess = true;
    }
    if (!waterAccess) return false;
  }
  if (world.lift > 1.4) {
    const elevation = groundHeight(world.heroX, world.heroZ) + world.lift;
    return x > expansion.westLimit + 1 && x < expansion.eastLimit && z > northEdge(x) + 1 &&
      z < city.bounds.south - 1 && cameraClearance(x, elevation + 0.65, z);
  }
  const dx = x - world.carX;
  const dz = z - world.carZ;
  const along = Math.sin(world.carYaw) * dx + Math.cos(world.carYaw) * dz;
  const side = Math.cos(world.carYaw) * dx - Math.sin(world.carYaw) * dz;
  const bodyClear = Math.abs(along) >= (isBike(world.vehicle) ? BIKES[world.vehicle].length / 2 : 2.18) + HERO_RADIUS || Math.abs(side) >= (isBike(world.vehicle) ? 0.38 : 0.96) + HERO_RADIUS;
  return bodyClear && pointClearOfVehicles(x, z, world.heroX, world.heroZ, traffic, null) && freeSpace(x, z, HERO_RADIUS, true);
}

export function canEnter(world: World) {
  'worklet';
  const dx = world.heroX - world.carX;
  const dz = world.heroZ - world.carZ;
  const along = Math.sin(world.carYaw) * dx + Math.cos(world.carYaw) * dz;
  const side = Math.cos(world.carYaw) * dx - Math.sin(world.carYaw) * dz;
  const mode = VEHICLES[world.vehicle].mode;
  if (mode === 'boat') return (world.swimming || world.lift < 0.3) && Math.hypot(dx, dz) < 5.8;
  if (mode === 'air') {
    const playerY = groundHeight(world.heroX, world.heroZ) + world.lift;
    const aircraftY = Math.max(0.18, groundHeight(world.carX, world.carZ)) + world.altitude;
    return !world.swimming && world.verticalSpeed === 0 && Math.abs(playerY - aircraftY) < 0.75 && Math.hypot(dx, dz) < 3.8;
  }
  return !world.swimming && world.lift < 0.3 && Math.abs(along) < 1.7 &&
    Math.abs(side) > (isBike(world.vehicle) ? 0.42 : 0.8) && Math.abs(side) < 2.8;
}

export function vehicleAtDoor(world: World, traffic: readonly TrafficCar[]) {
  'worklet';
  if (!world.walking || world.swimming || world.verticalSpeed !== 0 ||
    world.lift < 4 && isInsideGalleria(world.heroX, world.heroZ) || insideDistrictMall(world.heroX, world.heroZ)) return -1;
  let door = canEnter(world) ? -2 : -1;
  let nearest = door === -2 ? Math.hypot(world.heroX - world.carX, world.heroZ - world.carZ) : Infinity;
  const personal = world.trafficReturn;
  for (let index = -3; index < traffic.length; index += 1) {
    if (index === -2 || index === -1) continue;
    const car = index === -3 ? personal : traffic[index];
    if (!car) continue;
    const plane = isPlane(car.vehicle);
    if (index >= 0 && ((!plane && world.mission === 'running') || traffic[index].state === 'claimed' ||
      (plane && traffic[index].state === 'moving') || traffic[index].speed > 2.3)) continue;
    const dx = world.heroX - car.x;
    const dz = world.heroZ - car.z;
    const along = Math.sin(car.yaw) * dx + Math.cos(car.yaw) * dz;
    const side = Math.cos(car.yaw) * dx - Math.sin(car.yaw) * dz;
    const length = plane ? vehicleLength(car.vehicle) : 0;
    const distance = plane
      ? Math.hypot(Math.max(0, Math.abs(along) - length / 2), Math.max(0, Math.abs(side) - length * 0.48))
      : Math.hypot(dx, dz);
    if (distance >= nearest || distance > 3.1) continue;
    const mode = VEHICLES[car.vehicle].mode;
    if (mode === 'air') {
      const playerY = groundHeight(world.heroX, world.heroZ) + world.lift;
      const aircraftY = Math.max(0.18, groundHeight(car.x, car.z)) + (car.altitude ?? 0);
      if (Math.abs(playerY - aircraftY) >= 0.75) continue;
    } else if (world.lift > 0.3) continue;
    if (mode === 'road' && (Math.abs(along) >= 2.15 || Math.abs(side) < (isBike(car.vehicle) ? 0.42 : 0.85) || Math.abs(side) >= 2.8)) continue;
    nearest = distance;
    door = index;
  }
  return door;
}

function exitVehicle(world: World) {
  'worklet';
  world.exitRequested = false;
  const mode = VEHICLES[world.vehicle].mode;
  if (mode === 'road' && world.roadAirborne) {world.exitRequested = true; return;}
  if (mode === 'air' || mode === 'road' && world.roadY > groundHeight(world.carX, world.carZ) + 0.8) {
    const altitude = mode === 'road' ? world.roadY : Math.max(0.18, groundHeight(world.carX, world.carZ)) + world.altitude;
    let exitX = world.carX;
    let exitZ = world.carZ;
    for (const side of [1, -1]) {
      const x = world.carX + Math.cos(world.carYaw) * side * 1.9;
      const z = world.carZ - Math.sin(world.carYaw) * side * 1.9;
      if (x > expansion.westLimit + 1 && x < expansion.eastLimit && z > northEdge(x) + 1 &&
        z < city.bounds.south - 1 && cameraClearance(x, altitude + 0.65, z)) {
        exitX = x;
        exitZ = z;
        break;
      }
    }
    world.heroX = exitX;
    world.heroZ = exitZ;
    world.heroYaw = world.walkingYaw = world.moveYaw = world.carYaw;
    world.walking = true;
    world.sprinting = false;
    world.lift = Math.max(0, altitude + 0.18 - groundHeight(exitX, exitZ));
    world.verticalSpeed = world.lift > 0.45 ? -1.2 : 0;
    world.leapYaw = world.carYaw + (world.speed < 0 ? Math.PI : 0);
    world.leapSpeed = world.lift > 0.45 ? Math.min(9, Math.abs(world.speed) * 0.4) : 0;
    world.speed = world.steering = world.stride = world.heroPace = 0;
    return;
  }
  if (mode === 'boat') {
    for (const dock of WATER_DOCKS) {
      if (Math.hypot(world.carX - dock.x, world.carZ - dock.z) < 7) {
        world.heroX = dock.x < 100 ? 82.4 : 114.8;
        world.heroZ = dock.z;
        world.walking = true;
        world.swimming = false;
        world.speed = 0;
        world.lift = 0;
        return;
      }
    }
    world.exitBlocked = true;
    return;
  }
  const candidates = [Math.PI / 2, -Math.PI / 2, Math.PI, 0, Math.PI / 4, -Math.PI / 4, 3 * Math.PI / 4, -3 * Math.PI / 4];
  for (const angle of candidates) {
    const distance = Math.abs(Math.cos(angle)) > 0.5 ? 2.65 : 1.75;
    const exitX = world.carX + Math.sin(world.carYaw + angle) * distance;
    const exitZ = world.carZ + Math.cos(world.carYaw + angle) * distance;
    if ((exitX < city.bounds.east || isIsland(exitX, exitZ)) && heroFits(world, exitX, exitZ)) {
      world.heroX = exitX;
      world.heroZ = exitZ;
      world.heroYaw = world.carYaw;
      world.walkingYaw = world.carYaw;
      world.walking = true;
      world.sprinting = false;
      world.moveYaw = world.carYaw;
      world.boosting = false;
      world.boostTicks = 0;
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
  if (VEHICLES[world.vehicle].mode === 'air') {
    exitVehicle(world);
    return;
  }
  world.exitRequested = !world.exitRequested;
  if (world.exitRequested && Math.abs(world.speed) < 0.2) {
    exitVehicle(world);
  }
}

function parkVehicle(world: World, vehicle: VehicleId, place: Parking & {altitude?: number}) {
  'worklet';
  world.vehicle = vehicle;
  world.carX = place.x;
  world.carZ = place.z;
  world.carYaw = place.yaw;
  world.altitude = VEHICLES[vehicle].mode === 'air' ? place.altitude ?? 0 : 0;
  world.speed = 0;
  world.steering = 0;
  world.exitRequested = false;
  world.exitBlocked = false;
  world.nitro = 1;
  world.bikeCharge = 1;
  world.boosting = false;
  world.boostTicks = 0;
  world.roadTopSpeed = 0;
  world.roadGrip = 1;
  world.roadLength = vehicleLength(vehicle);
  resetRoadMotion(world);
}

export function restorePersonalVehicle(world: World, traffic: TrafficCar[]) {
  'worklet';
  const personal = world.trafficReturn;
  const car = traffic[world.trafficSeat];
  if (!personal || !car) return;
  car.x = world.carX;
  car.z = world.carZ;
  car.yaw = world.carYaw;
  car.altitude = world.altitude;
  car.speed = 0;
  car.state = 'parked';
  world.trafficSeat = -1;
  world.trafficReturn = null;
  parkVehicle(world, personal.vehicle, personal);
}

export function interactWithVehicle(world: World, traffic: TrafficCar[]) {
  'worklet';
  if (!world.walking) {
    toggleVehicle(world);
    return;
  }
  const door = vehicleAtDoor(world, traffic);
  if (door === -1) return;
  if (door === -2) {
    toggleVehicle(world);
    return;
  }
  restorePersonalVehicle(world, traffic);
  if (door >= 0) {
    const car = traffic[door];
    world.trafficReturn = {vehicle: world.vehicle, x: world.carX, z: world.carZ, yaw: world.carYaw, altitude: world.altitude};
    parkVehicle(world, car.vehicle, car);
    world.roadTopSpeed = car.topSpeed ?? 0;
    world.roadGrip = car.grip ?? 1;
    world.roadLength = car.length ?? world.roadLength;
    world.trafficSeat = door;
    car.state = 'claimed';
  }
  world.walking = false;
  world.sprinting = false;
  world.heroPace = 0;
  world.stride = 0;
}

export function missionCanStart(world: World, id: MissionId) {
  'worklet';
  const spot = CAMPAIGN[id].start;
  const x = world.walking ? world.heroX : world.carX;
  const z = world.walking ? world.heroZ : world.carZ;
  return world.mission !== 'running' && !world.swimming && !world.roadAirborne && world.altitude < 0.55 && world.lift < 0.3 &&
    (world.walking || Boolean(CAMPAIGN[id].loaner)) &&
    Math.abs(world.speed) < 1.4 && Math.hypot(spot.x - x, spot.z - z) < (world.walking ? 4 : 5);
}

export function endCampaign(world: World, savedHarborStage?: HarborStage) {
  'worklet';
  const currentId = world.missionId;
  const personal = world.loanerReturn;
  if (personal) {
    if (!world.walking) {
      const safe = currentId ? CAMPAIGN[currentId].start : city.spawn;
      world.heroX = safe.x;
      world.heroZ = safe.z;
      world.walking = true;
      world.swimming = false;
      world.lift = 0;
      world.verticalSpeed = 0;
    }
    parkVehicle(world, personal.vehicle, personal);
    world.loanerReturn = null;
  }
  if (currentId === 'handoff') world.harborStage = savedHarborStage ?? world.harborStage;
  world.mission = 'ready';
  world.missionId = null;
}

export function startCampaign(world: World, id: MissionId, attempt: number, checkpoint: number, remaining: number, resume = false) {
  'worklet';
  const mission = CAMPAIGN[id];
  world.attempt = attempt;
  world.missionId = id;
  world.mission = 'running';
  world.checkpoint = checkpoint;
  world.remaining = remaining;
  world.stride = 0;
  world.heroPace = 0;
  world.lift = 0;
  world.verticalSpeed = 0;
  world.swimming = false;
  world.sprinting = false;
  world.reverseHold = 0;
  if (id === 'handoff') {
    if (!resume) world.harborStage = 'pickup';
    world.walking = true;
  } else if (mission.loaner && mission.launch) {
    const recall = world.loanerReturn;
    if (!resume && !world.walking && VEHICLES[world.vehicle].mode === VEHICLES[mission.loaner].mode) return;
    world.loanerReturn = recall || {vehicle: world.vehicle, x: world.carX, z: world.carZ, yaw: world.carYaw};
    parkVehicle(world, mission.loaner, mission.launch);
    world.walking = false;
    if (checkpoint > 0) {
      const spot = mission.objectives[checkpoint - 1];
      const next = mission.objectives[checkpoint];
      world.carX = spot.x;
      world.carZ = spot.z;
      world.carYaw = Math.atan2(next.x - spot.x, next.z - spot.z);
      resetRoadMotion(world);
      if (VEHICLES[world.vehicle].mode === 'air') world.altitude = 14;
    }
  } else if (resume) {
    const spot = checkpoint > 0 ? mission.objectives[checkpoint - 1] : mission.start;
    world.heroX = spot.x;
    world.heroZ = spot.z;
    world.walking = true;
  }
}

export function startDelivery(world: World, attempt: number) {
  'worklet';
  startCampaign(world, 'checkpoint', attempt, 0, DELIVERY_SECONDS);
}

export function dispatchVehicle(world: World, vehicle: VehicleId, traffic: TrafficCar[], preferredPad = -1) {
  'worklet';
  if (!world.walking || world.mission === 'running') return false;
  const mode = VEHICLES[vehicle].mode;
  const candidates = mode === 'air' ? AIR_PADS : mode === 'boat' ? WATER_DOCKS : roadPickups;
  const length = vehicleLength(vehicle);
  const parkedTraffic = world.trafficSeat >= 0 ? {x: world.carX, z: world.carZ} : null;
  let best: Parking | undefined;
  let nearest = Infinity;
  for (let index = 0; index < candidates.length; index += 1) {
    const spot = candidates[index];
    if (preferredPad >= 0 && mode === 'air' && index !== preferredPad) continue;
    const range = Math.hypot(world.heroX - spot.x, world.heroZ - spot.z);
    if (range >= nearest ||
      mode === 'road' && (range < 5.5 || !carFits(spot.x, spot.z, spot.yaw, traffic, parkedTraffic, length)) ||
      mode === 'air' && (range < 2.7 || !cameraClearance(spot.x, groundHeight(spot.x, spot.z) + 1.2, spot.z))) continue;
    nearest = range;
    best = spot;
  }
  if (!best) return false;
  restorePersonalVehicle(world, traffic);
  parkVehicle(world, vehicle, best);
  return true;
}

export function canAdvanceJob(world: World) {
  'worklet';
  if (world.mission !== 'running' || !world.missionId || world.missionId === 'handoff') return false;
  const target = CAMPAIGN[world.missionId].objectives[world.checkpoint];
  if (!target) return false;
  const mode = world.walking ? 'foot' : VEHICLES[world.vehicle].mode;
  const x = world.walking ? world.heroX : world.carX;
  const z = world.walking ? world.heroZ : world.carZ;
  if (mode !== target.mode || Math.hypot(x - target.x, z - target.z) > (mode === 'foot' ? 2.8 : mode === 'air' ? 10 : 5.2)) return false;
  if (mode === 'road' && world.roadAirborne) return false;
  if (target.kind === 'stop') return Math.abs(world.speed) < 1.35 && world.altitude < 0.55;
  return mode !== 'air' || world.altitude > 5;
}

export function advanceJob(world: World) {
  'worklet';
  if (!world.missionId || !canAdvanceJob(world)) return;
  world.checkpoint += 1;
  if (world.checkpoint >= CAMPAIGN[world.missionId].objectives.length) world.mission = 'delivered';
}

function approach(from: number, to: number, amount: number) {
  'worklet';
  return from < to ? Math.min(to, from + amount) : Math.max(to, from - amount);
}

export function startNitro(world: World) {
  'worklet';
  if (world.walking || world.exitRequested || world.boostTicks > 0 || world.nitro < 1 || VEHICLES[world.vehicle].mode !== 'road') return false;
  world.boostTicks = NITRO_TICKS;
  return true;
}

const ROAD_GRAVITY = 18;

function settleSuspension(world: World, dt: number) {
  'worklet';
  world.roadSuspensionSpeed += (-100 * world.roadSuspension - 15 * world.roadSuspensionSpeed) * dt;
  world.roadSuspension = Math.max(-0.12, Math.min(0.12, world.roadSuspension + world.roadSuspensionSpeed * dt));
}

function flyRoadVehicle(world: World, steer: number, dt: number, traffic: readonly TrafficPosition[], people: readonly PersonPosition[]) {
  'worklet';
  // Momentum carries the car along its launch direction. Pedals do not brake or
  // accelerate a car in the air; steering supplies a small amount of air control.
  world.speed *= Math.exp(-0.015 * dt);
  const dx = Math.sin(world.roadFlightYaw) * world.speed * dt;
  const dz = Math.cos(world.roadFlightYaw) * world.speed * dt;
  const y = world.roadY + world.roadVelocityY * dt - 0.5 * ROAD_GRAVITY * dt * dt;
  world.roadVelocityY -= ROAD_GRAVITY * dt;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.35));
  let blocked = false;
  const halfLength = world.roadLength * 0.45;
  const sideWidth = world.roadLength < 3 ? 0.45 : 0.95;
  const originX = world.carX, originZ = world.carZ;
  for (let step = 1; step <= steps && !blocked; step += 1) {
    const t = step / steps, x = originX + dx * t, z = originZ + dz * t;
    const bottom = world.roadY + (y - world.roadY) * t;
    if (x < expansion.westLimit + 2 || x > expansion.eastLimit - 2 || z < northEdge(x, sideWidth) + 2 || z > city.bounds.south - 2) {blocked = true; break;}
    for (let corner = 0; corner < 4; corner += 1) {
      const along = corner < 2 ? halfLength : -halfLength, side = corner % 2 ? sideWidth : -sideWidth;
      const cx = x + Math.sin(world.carYaw) * along + Math.cos(world.carYaw) * side;
      const cz = z + Math.cos(world.carYaw) * along - Math.sin(world.carYaw) * side;
      // Ground contact is handled below; this sweep catches buildings and barriers.
      if (!cameraClearance(cx, Math.max(bottom + 0.7, groundHeight(cx, cz) + 0.35), cz)) {blocked = true; break;}
    }
    if (!blocked) {
      // Advance in small segments to avoid tunnelling through thin walls.
      world.carX = x;
      world.carZ = z;
    }
  }
  if (blocked) world.speed = 0;
  const floor = roadSupport(world.carX, world.carZ, world.carYaw, world.roadLength, world.roadY + 0.2);
  world.roadY = Math.max(floor, y);
  world.carYaw -= steer * dt * 0.18;
  const targetPitch = -Math.atan2(world.roadVelocityY * Math.sign(world.speed || 1), Math.max(9, Math.abs(world.speed)));
  world.roadPitch += (targetPitch - world.roadPitch) * (1 - Math.exp(-3.5 * dt));
  if (y <= floor && (world.roadVelocityY <= 0 || floor > y + 0.08)) {
    const impact = Math.max(0, -world.roadVelocityY);
    const backup = world.trafficReturn;
    if (floor < groundHeight(world.carX, world.carZ) + 1.4 &&
      !carFits(world.carX, world.carZ, world.carYaw, traffic, backup, world.roadLength, people)) world.speed = 0;
    world.speed *= Math.max(0.65, 1 - impact * 0.012);
    world.roadVelocityY = 0;
    world.roadAirborne = false;
    const front = groundHeight(world.carX + Math.sin(world.carYaw) * 1.2, world.carZ + Math.cos(world.carYaw) * 1.2);
    const rear = groundHeight(world.carX - Math.sin(world.carYaw) * 1.2, world.carZ - Math.cos(world.carYaw) * 1.2);
    world.roadPitch = Math.atan2(rear - front, 2.4);
    world.roadSuspensionSpeed = -Math.min(2.2, impact * 0.12);
  }
  settleSuspension(world, dt);
}

function drive(world: World, steer: number, gas: number, brake: number, level: number, dt: number, traffic: readonly TrafficPosition[], people: readonly PersonPosition[]) {
  'worklet';
  const bike = isBike(world.vehicle) ? BIKES[world.vehicle] : null;
  if (bike) world.bikeCharge = Math.max(0.15, Math.min(1, world.bikeCharge + (Math.abs(world.speed) < 0.3 ? dt / 40 : -dt / 600)));
  world.boosting = world.boostTicks > 0 && brake < 0.05 && !world.exitRequested;
  if (world.boostTicks > 0) {
    world.boostTicks -= 1;
    world.nitro = world.boostTicks / NITRO_TICKS;
  } else {
    world.nitro = Math.min(1, world.nitro + dt / 7);
  }
  if (world.roadAirborne) {
    flyRoadVehicle(world, steer, dt, traffic, people);
    return;
  }
  const oldGround = roadSupport(world.carX, world.carZ, world.carYaw, world.roadLength, world.roadY + 0.2);
  world.roadY = oldGround;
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
    const topSpeed = world.roadTopSpeed || VEHICLES[world.vehicle].speed;
    const maxSpeed = topSpeed + (world.vehicle === 'ferrari' && world.trafficSeat < 0 ? level * 3 : 0) +
      (world.boosting ? bike?.boost ?? 23 : 0);
    const throttle = world.boosting ? 1 : gas;
    const target = maxSpeed * throttle;
    const acceleration = speed > target ? 6 : bike
      ? bike.acceleration * (195 / bike.weight) ** 0.2 * (0.6 + world.bikeCharge * 0.4) + (world.boosting ? 15 : 0)
      : world.boosting ? 25 : 12 + level * 1.3;
    speed = approach(speed, target, acceleration * dt);
  }

  world.steering += ((world.exitRequested ? 0 : steer) - world.steering) * (1 - Math.exp(-16 * dt));
  const grip = Math.min(1, Math.abs(speed) / 2.2);
  const turnRate = (bike ? 2.0 * bike.handling : 2.0 * world.roadGrip) / (1 + Math.abs(speed) * (bike ? 0.047 : 0.055));
  let yaw = world.carYaw - world.steering * Math.sign(speed) * grip * turnRate * dt;
  const dx = Math.sin(yaw) * speed * dt;
  const dz = Math.cos(yaw) * speed * dt;
  let nextX = world.carX + dx;
  let nextZ = world.carZ + dz;
  const backup = world.trafficReturn;
  const parked = backup && VEHICLES[backup.vehicle].mode === 'road' ? backup : null;
  const impactSpeed = Math.abs(speed);
  const from = {x: world.carX, z: world.carZ, yaw: world.carYaw};
  const onRoof = oldGround > groundHeight(world.carX, world.carZ) + 1.4;
  const canKnockBack = impactSpeed >= 5 && !onRoof;
  let canMove = onRoof
    ? cameraClearance(nextX, oldGround + 0.8, nextZ) && nextX > expansion.westLimit + 2 &&
      nextX < expansion.eastLimit - 2 && nextZ > northEdge(nextX) + 2 && nextZ < city.bounds.south - 2
    : carFits(nextX, nextZ, yaw, traffic, parked, world.roadLength, people, canKnockBack, from);
  if (!canMove && !onRoof && impactSpeed > 0.01 && yaw !== from.yaw) {
    const straightX = from.x + Math.sin(from.yaw) * speed * dt;
    const straightZ = from.z + Math.cos(from.yaw) * speed * dt;
    if (carFits(straightX, straightZ, from.yaw, traffic, parked, world.roadLength, people, canKnockBack, from)) {
      nextX = straightX;
      nextZ = straightZ;
      yaw = from.yaw;
      canMove = true;
    }
  }
  if (!canMove && !onRoof && impactSpeed > 0.01) {
    const xFirst = Math.abs(dx) >= Math.abs(dz);
    for (const slideX of [xFirst, !xFirst]) {
      const distance = slideX ? dx : dz;
      if (Math.abs(distance) < 0.001) continue;
      const slideToX = slideX ? nextX : world.carX;
      const slideToZ = slideX ? world.carZ : nextZ;
      if (carFits(slideToX, slideToZ, yaw, traffic, parked, world.roadLength, people, false, from)) {
        nextX = slideToX;
        nextZ = slideToZ;
        speed = Math.sign(speed) * Math.abs(distance) / dt * 0.65;
        canMove = true;
        break;
      }
    }
  }
  if (canMove && !onRoof) {
    const distance = Math.hypot(nextX - world.carX, nextZ - world.carZ);
    const samples = Math.ceil(distance / 0.4);
    for (let i = 1; i < samples; i += 1) {
      const fraction = i / samples;
      const x = world.carX + (nextX - world.carX) * fraction;
      const z = world.carZ + (nextZ - world.carZ) * fraction;
      if (!carFits(x, z, yaw, [], null, world.roadLength)) {
        canMove = false;
        break;
      }
    }
  }
  if (canMove) {
    if (canKnockBack) {
      const sin = Math.sin(yaw);
      const cos = Math.cos(yaw);
      for (const person of people) {
        const impact = person.impact;
        if (!impact || impact.time || person.child || person.health <= 0) continue;
        const dx = person.x - nextX;
        const dz = person.z - nextZ;
        const lateral = cos * dx - sin * dz;
        if (Math.abs(sin * dx + cos * dz) >= world.roadLength * 0.5 + 0.35 ||
          Math.abs(lateral) >= (world.roadLength < 3 ? 0.83 : 1.55)) continue;
        const push = Math.min(19, impactSpeed * 0.65) * Math.sign(speed);
        const sideways = (lateral < 0 ? -1 : 1) * 3.8;
        impact.x = sin * push + cos * sideways;
        impact.z = cos * push - sin * sideways;
        impact.rise = Math.min(9, 2.6 + impactSpeed * 0.21);
        impact.lift = 0;
        impact.time = 1.25;
        person.health = Math.max(0, person.health - impactSpeed / 15);
      }
    }
    world.carX = nextX;
    world.carZ = nextZ;
    world.carYaw = yaw;
    if (!onRoof) {
      world.roadSafe.x = nextX;
      world.roadSafe.z = nextZ;
      world.roadSafe.yaw = yaw;
    }
  } else {
    // Allow the wheels to turn the car away from an obstacle if the new footprint is clear.
    const escapeYaw = from.yaw - world.steering * Math.sign(speed) * Math.max(grip, 0.35) * turnRate * dt;
    if (escapeYaw !== from.yaw && carFits(from.x, from.z, escapeYaw, traffic, parked, world.roadLength, people, false, from)) {
      world.carYaw = escapeYaw;
    }
    speed = 0;
  }
  world.speed = speed;
  const floor = roadSupport(world.carX, world.carZ, world.carYaw, world.roadLength, oldGround + 0.2);
  const ballisticY = oldGround + world.roadVelocityY * dt - 0.5 * ROAD_GRAVITY * dt * dt;
  const moving = Math.abs(speed) > 7;
  if (moving && ballisticY > floor + 0.025 && (world.roadVelocityY > 1.2 || oldGround - floor > 0.2)) {
    world.roadAirborne = true;
    world.roadY = ballisticY;
    world.roadVelocityY -= ROAD_GRAVITY * dt;
    world.roadFlightYaw = world.carYaw;
  } else {
    world.roadY = floor;
    world.roadVelocityY = speed === 0 ? 0 : (floor - oldGround) / dt;
  }
  const front = groundHeight(world.carX + Math.sin(world.carYaw) * 1.2, world.carZ + Math.cos(world.carYaw) * 1.2);
  const rear = groundHeight(world.carX - Math.sin(world.carYaw) * 1.2, world.carZ - Math.cos(world.carYaw) * 1.2);
  world.roadPitch += (Math.atan2(rear - front, 2.4) - world.roadPitch) * (1 - Math.exp(-14 * dt));
  settleSuspension(world, dt);
  if (world.exitRequested && !world.roadAirborne && Math.abs(speed) < 0.2) {
    exitVehicle(world);
  }
}

function recoverStuckRoadVehicle(world: World, traffic: readonly TrafficPosition[], people: readonly PersonPosition[]) {
  'worklet';
  const overWater = world.carX > city.bounds.east && !isIsland(world.carX, world.carZ);
  const inWater = overWater && (!world.roadAirborne || world.roadY <= city.water.surface + 0.1);
  if (!inWater && (world.roadAirborne || world.roadY > groundHeight(world.carX, world.carZ) + 0.8 ||
    carFits(world.carX, world.carZ, world.carYaw, [], null, world.roadLength))) return false;
  const {x, z, yaw} = world.roadSafe;
  let recovery = world.roadSafe;
  if (!carFits(x, z, yaw, traffic, null, world.roadLength, people)) {
    let distance = Infinity;
    recovery = {...city.parking, yaw: HALF_PI};
    for (const pickup of roadPickups) {
      const range = Math.hypot(pickup.x - world.carX, pickup.z - world.carZ);
      if (range < distance && carFits(pickup.x, pickup.z, pickup.yaw, traffic, null, world.roadLength, people)) {
        distance = range;
        recovery = pickup;
      }
    }
  }
  world.carX = recovery.x;
  world.carZ = recovery.z;
  world.carYaw = recovery.yaw;
  world.speed = 0;
  world.steering = 0;
  world.boostTicks = 0;
  world.boosting = false;
  world.reverseHold = 0;
  world.exitRequested = false;
  world.exitBlocked = false;
  world.roadRecoveries += 1;
  resetRoadMotion(world);
  return true;
}

export function jump(world: World, forwardYaw = world.heroYaw) {
  'worklet';
  if (!world.walking || world.swimming || world.verticalSpeed !== 0 || insideDistrictMall(world.heroX, world.heroZ)) return false;
  if (world.lift > 0 && roofLift(world.heroX, world.heroZ,
    groundHeight(world.heroX, world.heroZ) + world.lift) < world.lift - 0.05) return false;
  world.verticalSpeed = 5.1;
  world.leapYaw = world.heroPace > 1 ? world.moveYaw : forwardYaw;
  world.leapSpeed = Math.max(2.8, Math.min(5.75, world.heroPace));
  return true;
}

function flyPlane(world: World, takeoff: number, steer: number, gas: number, brake: number, climb: boolean, descend: boolean, dt: number) {
  'worklet';
  const airborne = world.altitude > 0.18;
  const target = airborne ? Math.max(takeoff * 0.9, gas * VEHICLES[world.vehicle].speed) : gas * VEHICLES[world.vehicle].speed;
  const speed = approach(world.speed, brake > 0.05 ? (airborne ? takeoff * 0.85 : 0) : target,
    dt * (brake > 0.05 ? 22 : world.vehicle === 'passengerJet' ? 12 : 14));
  world.steering += (steer - world.steering) * (1 - Math.exp(-6 * dt));
  const yaw = world.carYaw - world.steering * (airborne ? 0.75 : 0.85 + 0.3 * Math.min(1, speed / 4)) * dt;
  const x = world.carX + Math.sin(yaw) * speed * dt;
  const z = world.carZ + Math.cos(yaw) * speed * dt;
  const onRunway = onAirportRunway(x, z);
  const taxiClear = cameraClearance(x, Math.max(0.18, groundHeight(world.carX, world.carZ)) + 0.9, z);
  const shortField = !onRunway || !taxiClear;
  const lifting = climb && brake <= 0.05 && (airborne || speed >= takeoff || shortField && gas >= 0.7);
  if (lifting) world.altitude = Math.min(120, world.altitude + 9.5 * dt);
  if (descend && airborne) world.altitude = Math.max(onRunway ? 0 : Math.min(5.5, world.altitude), world.altitude - 7 * dt);
  const oldGround = Math.max(0.18, groundHeight(world.carX, world.carZ));
  const nextGround = Math.max(0.18, groundHeight(x, z));
  const height = oldGround + world.altitude;
  const grounded = world.altitude <= 0.18;
  const inBounds = x > expansion.westLimit + 2 && x < expansion.eastLimit - 2 && z > northEdge(x) + 2 && z < city.bounds.south - 2;
  const aboveMall = !insideDistrictMall(x, z) || height > districtMall.floorHeight * districtMall.floors + 1;
  const clear = grounded
    ? Math.abs(nextGround - oldGround) < 0.55 && taxiClear
    : aboveMall && height > nextGround + 0.1 && cameraClearance(x, height + 1, z);
  if (inBounds && clear) {
    world.carX = x;
    world.carZ = z;
    if (!grounded) world.altitude = Math.max(0.2, height - nextGround);
  }
  world.speed = inBounds && clear ? speed : lifting ? Math.max(speed, takeoff * 0.6) : 0;
  world.carYaw = yaw;
  world.roadPitch += (((climb && !grounded ? -0.18 : descend && !grounded ? 0.12 : 0) - world.roadPitch) * Math.min(1, dt * 5));
}

function updateDistrictMall(world: World, forwardZ: number, dt: number) {
  'worklet';
  const stairs = districtMall.escalators;
  if (world.escalator === 0) {
    if (world.mallLevel + 1 < districtMall.floors && Math.abs(world.heroX - stairs.upX) < stairs.halfWidth &&
      world.heroZ >= stairs.north - 1.6 && world.heroZ <= stairs.north + 0.1 && forwardZ > 0.07) {
      world.escalator = 1;
      world.heroZ = stairs.north;
    } else if (world.mallLevel > 0 && Math.abs(world.heroX - stairs.downX) < stairs.halfWidth &&
      world.heroZ >= stairs.south - 0.1 && world.heroZ <= stairs.south + 1.6 && forwardZ < -0.07) {
      world.escalator = -1;
      world.heroZ = stairs.south;
    }
  }
  const travel = stairs.south - stairs.north;
  if (world.escalator) {
    const goingUp = world.escalator === 1;
    world.heroX = goingUp ? stairs.upX : stairs.downX;
    world.heroZ += world.escalator * 3.65 * dt;
    world.heroYaw = goingUp ? 0 : Math.PI;
    world.heroPace = 0;
    if (goingUp ? world.heroZ >= stairs.south : world.heroZ <= stairs.north) {
      world.mallLevel += world.escalator;
      world.heroZ = goingUp ? stairs.south + 0.8 : stairs.north - 0.8;
      world.escalator = 0;
    }
  }
  const fraction = world.escalator > 0 ? (world.heroZ - stairs.north) / travel :
    world.escalator < 0 ? -(stairs.south - world.heroZ) / travel : 0;
  world.lift = (world.mallLevel + fraction) * districtMall.floorHeight;
  world.verticalSpeed = 0;
  world.leapSpeed = 0;
}

function driveSpecialVehicle(world: World, steer: number, gas: number, brake: number, climb: boolean, descend: boolean, dt: number) {
  'worklet';
  if (isPlane(world.vehicle)) {
    flyPlane(world, PLANE_SPECS[world.vehicle].takeoff, steer, gas, brake, climb, descend, dt);
    return;
  }
  const vehicle = VEHICLES[world.vehicle];
  const airborne = vehicle.mode === 'air';
  const yaw = world.carYaw - steer * (airborne ? 1.6 : 1.3) * dt;
  const target = world.exitRequested ? 0 : (gas - brake * 0.35) * vehicle.speed;
  let speed = approach(world.speed, target, (airborne ? 13 : 9) * dt);
  const x = world.carX + Math.sin(yaw) * speed * dt;
  const z = world.carZ + Math.cos(yaw) * speed * dt;
  const {east, north, south} = city.bounds;
  if (airborne) {
    let onPad = false;
    for (const pad of LANDING_PADS) {
      if (Math.hypot(world.carX - pad.x, world.carZ - pad.z) < 6.5) onPad = true;
    }
    const lift = (Number(climb) - Number(descend || world.exitRequested)) * 7.2 * dt;
    const clearance = onPad ? 0 : 5.5;
    if (lift > 0) world.altitude = Math.min(62, world.altitude + lift);
    if (lift < 0) world.altitude = Math.max(Math.min(world.altitude, clearance), world.altitude + lift);
    if (world.altitude > 1.65 && x > expansion.westLimit + 3 && x < expansion.eastLimit - 2 && z > north + 3 && z < south - 3 &&
      cameraClearance(x, Math.max(0.18, groundHeight(world.carX, world.carZ)) + world.altitude + 0.4, z)) {
      world.carX = x;
      world.carZ = z;
    } else {
      speed = 0;
    }
  } else if (x > east + 1.3 && x < expansion.eastLimit - 1.2 && z > north + 2 && z < south - 2 && !isIsland(x, z)) {
    world.carX = x;
    world.carZ = z;
  } else {
    speed = 0;
  }
  world.carYaw = yaw;
  world.speed = speed;
  if (world.exitRequested && Math.abs(speed) < 0.2 && world.altitude < 0.55) exitVehicle(world);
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
  climb = false,
  traffic: readonly TrafficPosition[] = [],
  descend = false,
  people: readonly PersonPosition[] = [],
) {
  'worklet';
  const dt = SIMULATION_STEP;
  if (world.walking) {
    if (VEHICLES[world.vehicle].mode === 'air' && world.altitude > 0) {
      world.altitude = settleAircraft(world.carX, world.carZ, world.altitude, dt);
    }
    const yaw = world.walkingYaw + orbit;
    const districtInterior = insideDistrictMall(world.heroX, world.heroZ);
    const input = Math.min(1, Math.hypot(steer, forward));
    const autoForward = autoRun && input < 0.12 && !world.swimming;
    world.sprinting = !world.swimming && (autoRun || input >= (world.sprinting ? 0.81 : 0.94));
    const sinYaw = Math.sin(yaw);
    const cosYaw = Math.cos(yaw);
    let dx = autoForward ? sinYaw : sinYaw * forward - cosYaw * steer;
    let dz = autoForward ? cosYaw : cosYaw * forward + sinYaw * steer;
    if (world.swimming) {
      const drag = 1 - Math.exp(-4.4 * dt);
      world.swimX += (dx - world.swimX) * drag;
      world.swimZ += (dz - world.swimZ) * drag;
      dx = world.swimX;
      dz = world.swimZ;
    }
    const flying = !districtInterior && !world.swimming && climb && (world.lift > 0 || world.verticalSpeed > 0);
    if (flying) world.leapSpeed = 0;
    const leaping = !flying && !world.swimming && world.leapSpeed > 0 && (world.lift > 0 || world.verticalSpeed !== 0);
    if (leaping) {
      if (input > 0.18) {
        const turn = Math.atan2(dx, dz) - world.leapYaw;
        world.leapYaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * dt * 1.3;
      }
      dx = Math.sin(world.leapYaw);
      dz = Math.cos(world.leapYaw);
    }
    const strength = Math.min(1, Math.hypot(dx, dz));
    const sprintSpeed = RUN_SPEED * (autoRun ? 1 : 0.80 + strength * 0.20);
    const targetSpeed = leaping ? world.leapSpeed : strength > 0.06 ? flying ? 13 * strength : world.swimming ? 2.55 * strength :
      world.sprinting ? sprintSpeed : WALK_SPEED * strength : 0;
    const wasMoving = world.stride > 0.10;
    world.stride = targetSpeed ? approach(world.stride, targetSpeed, (world.stride > targetSpeed ? 15 : 10.5) * dt) : 0;
    world.heroPace = 0;
    if (targetSpeed && !world.escalator) {
      const previousX = world.heroX;
      const previousZ = world.heroZ;
      const requestedYaw = Math.atan2(dx, dz);
      if (requestedYaw !== world.moveYaw) {
        const deltaYaw = requestedYaw - world.moveYaw;
        const turn = Math.atan2(Math.sin(deltaYaw), Math.cos(deltaYaw));
        world.moveYaw = !leaping && world.sprinting && wasMoving ? world.moveYaw + turn * (1 - Math.exp(-14 * dt)) : requestedYaw;
      }
      const move = dt * (leaping ? world.leapSpeed : world.stride);
      const x = world.heroX + Math.sin(world.moveYaw) * move;
      const z = world.heroZ + Math.cos(world.moveYaw) * move;
      const elevation = world.lift > 0 && !world.swimming ? groundHeight(previousX, previousZ) + world.lift : null;
      if (x !== world.heroX && heroFits(world, x, world.heroZ, traffic)) {
        world.heroX = x;
        if (elevation !== null) world.lift = Math.max(0, elevation - groundHeight(x, world.heroZ));
      }
      if (z !== world.heroZ && heroFits(world, world.heroX, z, traffic)) {
        world.heroZ = z;
        if (elevation !== null) world.lift = Math.max(0, elevation - groundHeight(world.heroX, z));
      }
      const movedX = world.heroX - previousX;
      const movedZ = world.heroZ - previousZ;
      const distance = Math.hypot(movedX, movedZ);
      world.heroPace = distance / dt;
      if (distance > 0 && !world.swimming && !leaping && !flying && world.verticalSpeed === 0) {
        const runMix = Math.max(0, Math.min(1, (world.heroPace - 2.1) / 3.7));
        const phase = world.gait + distance / (0.88 + 0.94 * runMix);
        world.steps += Math.floor(phase) - Math.floor(world.gait);
        world.gait = phase % 2;
      }
      const targetYaw = distance > 0.0001 ? Math.atan2(movedX, movedZ) : world.moveYaw;
      const difference = targetYaw - world.heroYaw;
      world.heroYaw += Math.atan2(Math.sin(difference), Math.cos(difference)) * (1 - Math.exp(-15 * dt));
    }
    const inWater = world.heroX > city.bounds.east && !isIsland(world.heroX, world.heroZ) &&
      (world.swimming || world.lift < 1.1);
    if (inWater !== world.swimming) {
      world.swimming = inWater;
      world.leapSpeed = 0;
      world.lift = inWater ? 0.42 : 0;
      world.verticalSpeed = inWater ? Math.min(0.5, world.verticalSpeed) : 0;
      world.swimX = inWater ? dx * 0.65 : 0;
      world.swimZ = inWater ? dz * 0.65 : 0;
    }
    if (insideDistrictMall(world.heroX, world.heroZ) && world.lift < districtMall.floors * districtMall.floorHeight) {
      updateDistrictMall(world, dz, dt);
    } else if (world.swimming) {
      world.verticalSpeed += (-world.lift * 17 - world.verticalSpeed * 5) * dt;
      world.lift += world.verticalSpeed * dt;
    } else if (world.lift > 0 || world.verticalSpeed !== 0) {
      const floor = world.lift > 1.4 ? roofLift(world.heroX, world.heroZ,
        groundHeight(world.heroX, world.heroZ) + world.lift) : 0;
      world.verticalSpeed = flying ? approach(world.verticalSpeed, world.lift < 54 ? 5 : 0, 18 * dt) : world.verticalSpeed - 10.8 * dt;
      world.lift = Math.max(floor, world.lift + world.verticalSpeed * dt);
      if (world.lift === floor) {
        world.verticalSpeed = 0;
        world.leapSpeed = 0;
      }
    }
  } else {
    if (VEHICLES[world.vehicle].mode === 'road') {
      if (!recoverStuckRoadVehicle(world, traffic, people)) {
        drive(world, carSteer, throttle, brake, engineLevel, dt, traffic, people);
        if (!world.walking && (world.roadAirborne || world.carX > city.bounds.east || world.speed === 0)) {
          recoverStuckRoadVehicle(world, traffic, people);
        }
      }
    } else driveSpecialVehicle(world, carSteer, throttle, brake, climb, descend, dt);
  }

  if (world.harborStage === 'drive' && Math.abs(world.speed) < 1.8 &&
    Math.hypot(world.carX - harbor.bay.x, world.carZ - harbor.bay.z) < 3.25) {
    world.harborStage = 'handoff';
  }

  if (world.mission === 'running' && world.missionId && world.missionId !== 'handoff') {
    const job = CAMPAIGN[world.missionId];
    if (job.seconds > 0) {
      world.remaining = Math.max(0, world.remaining - dt);
      if (world.remaining === 0) {
        world.mission = 'expired';
        return;
      }
    }
    const objective = job.objectives[world.checkpoint];
    if (objective && objective.kind !== 'interact') advanceJob(world);
  }
}
