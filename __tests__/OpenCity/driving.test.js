import {runInNewContext} from 'node:vm';
import {createWorld, dispatchVehicle, restoreLocation, stepWorld} from '../../src/Games/OpenCity/simulation';

function loadWorklet(worklet) {
  const closure = Object.fromEntries(Object.entries(worklet.__closure).map(([name, value]) => [
    name, value?.__workletHash ? loadWorklet(value) : value,
  ]));
  return runInNewContext(`(${worklet.__initData.code})`).bind({__closure: closure});
}

test('restores a saved car and its terrain height using only the captured worklets', () => {
  const world = createWorld();
  const location = {walking: false, vehicle: world.vehicle, x: world.carX, z: world.carZ, yaw: world.carYaw, altitude: 0};
  const restore = loadWorklet(restoreLocation);

  world.roadY = -100;
  expect(restore(world, location, true)).toBe(true);
  expect(world.walking).toBe(false);
  expect(world.roadY).toBeGreaterThanOrEqual(0);
});

function drivingWorld(speed) {
  const world = createWorld();
  world.walking = false;
  world.carX = -24;
  world.carZ = 57.8;
  world.carYaw = 0;
  world.speed = speed;
  return world;
}

function steer(world, direction) {
  for (let i = 0; i < 12; i += 1) {
    stepWorld(world, 0, 0, 1, 0, 0, 0, false, direction);
  }
}

test('steering responds in opposite directions while driving forward', () => {
  const left = drivingWorld(5);
  const right = drivingWorld(5);
  steer(left, -1);
  steer(right, 1);
  expect(left.carYaw).toBeGreaterThan(0);
  expect(right.carYaw).toBeLessThan(0);
  expect(left.carX).toBeGreaterThan(right.carX);
});

test('steering input is smoothed when released', () => {
  const world = drivingWorld(5);
  steer(world, 1);
  const turning = world.steering;
  stepWorld(world, 0, 0, 1, 0, 0, 0, false, 0);
  expect(world.steering).toBeGreaterThan(0);
  expect(world.steering).toBeLessThan(turning);
});

test('recovers a road vehicle on the same tick it reaches the water', () => {
  const world = createWorld();
  Object.assign(world, {
    walking: false,
    carX: 90,
    carZ: 55,
    roadY: -0.29,
    roadAirborne: true,
    roadVelocityY: -6,
    speed: 20,
    roadSafe: {x: 76, z: 55, yaw: Math.PI / 2},
  });

  loadWorklet(stepWorld)(world, 0, 0, 1, 0, 0, 0);

  expect(world.carX).toBe(76);
  expect(world.roadRecoveries).toBe(1);
  expect(world.roadAirborne).toBe(false);
  expect(world.speed).toBe(0);
  expect(world.walking).toBe(false);
});

test('cars and bikes can be called mid-block while boats use the closest dock', () => {
  const world = createWorld();
  Object.assign(world, {heroX: -64, heroZ: -31});
  expect(dispatchVehicle(world, 'ferrari', [])).toBe(true);
  expect(Math.hypot(world.carX - world.heroX, world.carZ - world.heroZ)).toBeLessThan(12);
  expect(dispatchVehicle(world, 'superbike', [])).toBe(true);
  expect(Math.hypot(world.carX - world.heroX, world.carZ - world.heroZ)).toBeLessThan(12);

  Object.assign(world, {heroX: 116, heroZ: -140});
  expect(dispatchVehicle(world, 'boat', [])).toBe(true);
  expect(world.carX).toBe(112);
  expect(world.carZ).toBe(-142);
});

test('an upgraded stunt bump launches a car at road speed', () => {
  const world = createWorld();
  Object.assign(world, {walking: false, carX: -64, carZ: -93, carYaw: 0, speed: 24});
  let maximumHeight = 0;
  for (let frame = 0; frame < 75; frame += 1) {
    stepWorld(world, 0, 0, 1, 0, 0, 0);
    if (world.roadAirborne) maximumHeight = Math.max(maximumHeight, world.roadY);
  }
  expect(maximumHeight).toBeGreaterThan(1);
});

test('a diagonal scrape against a building slides along the clear side', () => {
  const world = createWorld();
  Object.assign(world, {walking: false, carX: -35.7, carZ: -37, carYaw: -Math.PI / 4, speed: 32});

  stepWorld(world, 0, 0, 1, 0, 0, 0);

  expect(world.carX).toBe(-35.7);
  expect(world.carZ).toBeGreaterThan(-37);
  expect(world.speed).toBeGreaterThan(0);
  expect(world.roadRecoveries).toBe(0);
});

test('a car overlapping a building is put back at its last clear position', () => {
  const world = createWorld();
  Object.assign(world, {walking: false, carX: -46, carZ: -37, speed: 1, roadSafe: {x: -35, z: -37, yaw: 0}});

  stepWorld(world, 0, 0, 1, 0, 0, 0);

  expect(world.carX).toBe(-35);
  expect(world.carZ).toBe(-37);
  expect(world.speed).toBe(0);
  expect(world.roadRecoveries).toBe(1);
});
