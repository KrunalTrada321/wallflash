import {runInNewContext} from 'node:vm';
import {createWorld, dispatchVehicle, interactWithVehicle, restoreLocation, stepWorld} from '../../src/Games/OpenCity/simulation';
import {createTraffic, FIRST_PUBLIC_BIKE_INDEX, updateTraffic} from '../../src/Games/OpenCity/streetLife';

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

test.each([false, true])('a car can pull away from overlapping traffic and pedestrians (reverse: %s)', reverse => {
  const world = drivingWorld(0);
  const direction = reverse ? -1 : 1;
  const traffic = [{x: world.carX, z: world.carZ - direction * 2.5}];
  const people = [{x: world.carX, z: world.carZ - direction * 1.6, health: 1}];
  const start = world.carZ;
  const step = loadWorklet(stepWorld);
  for (let i = 0; i < 50; i += 1) {
    step(world, 0, 0, reverse ? 0 : 1, reverse ? 1 : 0, 0, 0, false, 0, false, traffic, false, people);
  }
  expect((world.carZ - start) * direction).toBeGreaterThan(1);
  expect(world.roadRecoveries).toBe(0);
});

test.each([1, -1])('the Marina ramp launches cars approaching from either end (%s)', direction => {
  const world = createWorld();
  Object.assign(world, {walking: false, carX: direction > 0 ? -29 : -1, carZ: 55,
    carYaw: direction * Math.PI / 2, speed: 16});
  let launched = false;
  for (let i = 0; i < 55; i += 1) {
    stepWorld(world, 0, 0, 1, 0, 0, 0);
    launched ||= world.roadAirborne && world.roadY > 1.5;
  }
  expect(launched).toBe(true);
  expect(world.roadRecoveries).toBe(0);
});

test('a road car can drive onto the new North Harbor ground and turn back', () => {
  const world = createWorld();
  expect(restoreLocation(world, {walking: false, vehicle: 'ferrari', x: 64, z: -234, yaw: Math.PI, altitude: 0}, true))
    .toBe(true);
  for (let i = 0; i < 240; i += 1) stepWorld(world, 0, 0, 1, 0, 0, 0);
  expect(world.carZ).toBeLessThan(-270);
  expect(world.carZ).toBeGreaterThan(-299);
  const stoppedAt = world.carZ;
  for (let i = 0; i < 130; i += 1) stepWorld(world, 0, 0, 0, 1, 0, 0);
  expect(world.carZ).toBeGreaterThan(stoppedAt + 5);
  expect(world.roadRecoveries).toBe(0);
});

test.each([0, FIRST_PUBLIC_BIKE_INDEX + 3])('routed vehicle %s stops at a red light and proceeds on green', index => {
  const traffic = createTraffic();
  const car = traffic[index];
  Object.assign(car, {x: traffic[0].x, z: traffic[0].z, yaw: traffic[0].yaw, distance: traffic[0].distance, speed: 12});
  traffic.forEach((other, i) => {if (i !== index) other.state = 'claimed';});
  const update = loadWorklet(updateTraffic);
  for (let i = 0; i < 40; i += 1) update(traffic, 0.05, 800, 800, 800, 800, false, undefined, [], 12 + i * 0.05);
  expect(car.x).toBeCloseTo(-72.5);
  expect(car.speed).toBe(0);

  const world = createWorld();
  Object.assign(world, {heroX: car.x, heroZ: car.z + 1.6});
  interactWithVehicle(world, traffic.map(vehicle => ({...vehicle})));
  expect(world.trafficSeat).toBe(index);
  for (let i = 0; i < 40; i += 1) update(traffic, 0.05, 800, 800, 800, 800, false, undefined, [], 24 + i * 0.05);
  expect(car.x).toBeGreaterThan(-67);
});
