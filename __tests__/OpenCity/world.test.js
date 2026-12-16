jest.mock('react-native-mmkv', () => ({MMKV: jest.fn()}));

import {createWorld, restoreLocation, stepWorld, pointClearOfVehicles, startDelivery} from '../../src/Games/OpenCity/simulation';
import {buyEngineUpgrade, creditRewardedAd, decodeLocation, decodeProgress, initialProgress} from '../../src/Games/OpenCity/progress';

const location = {x: -24, z: 57.8, yaw: 0, walking: true, vehicle: 'ferrari', altitude: 0};

test.each([stepWorld, restoreLocation, startDelivery])('%p captures initialized render worklet dependencies', worklet => {
  const pending = [worklet];
  const checked = new Set();
  while (pending.length) {
    const current = pending.pop();
    if (checked.has(current)) continue;
    checked.add(current);
    expect(current.__closure).toBeDefined();
    for (const dependency of Object.values(current.__closure)) {
      expect(dependency).toBeDefined();
      if (typeof dependency === 'function' && dependency.__closure) pending.push(dependency);
    }
  }
});

test('credits completed videos once and spends the saved balance on an engine upgrade', () => {
  const day = '2026-12-16';
  const earned = creditRewardedAd(initialProgress, day, 'first');
  expect(earned.cash).toBe(100);
  expect(creditRewardedAd(earned, day, 'first')).toBe(earned);
  expect(buyEngineUpgrade(earned)).toBe(earned);

  const upgraded = buyEngineUpgrade(creditRewardedAd(earned, day, 'second'));
  const saved = decodeProgress(JSON.stringify(upgraded));
  expect(saved).toMatchObject({cash: 80, engineLevel: 1, adCount: 2});
  expect(saved.history[0]).toMatchObject({description: 'Engine upgrade Lv. 1', coins: -120});
});

test('validates saved locations and restores a player on foot', () => {
  expect(decodeLocation(JSON.stringify({...location, x: 9999}))).toBeNull();
  expect(decodeLocation('{bad json')).toBeNull();
  const saved = decodeLocation(JSON.stringify(location));
  const world = createWorld();
  expect(restoreLocation(world, saved, true)).toBe(true);
  expect(world.heroX).toBe(location.x);
  expect(world.heroZ).toBe(location.z);
  expect(world.walking).toBe(true);
});

test('restores an owned vehicle and rejects an unauthorized one', () => {
  const saved = {...location, walking: false};
  const world = createWorld();
  expect(restoreLocation(world, saved, false)).toBe(false);
  expect(restoreLocation(world, saved, true)).toBe(true);
  expect(world.walking).toBe(false);
  expect(world.carX).toBe(saved.x);
  expect(world.carZ).toBe(saved.z);
});

test('people cannot enter vehicles and can escape an existing overlap', () => {
  const car = {x: 0, z: 0, yaw: 0, length: 4.56};
  expect(pointClearOfVehicles(0, 1, 0, 4, [car], null)).toBe(false);
  expect(pointClearOfVehicles(0, 1.5, 0, 1, [car], null)).toBe(true);
});

test('a walking player stops at a traffic vehicle', () => {
  const world = createWorld();
  world.heroX = -24;
  world.heroZ = 57.8;
  world.walkingYaw = 0;
  const traffic = [{x: -24, z: 62, yaw: 0, length: 4.56, state: 'parked'}];
  for (let i = 0; i < 120; i += 1) stepWorld(world, 0, 1, 0, 0, 0, 0, false, 0, false, traffic);
  expect(world.heroZ).toBeLessThan(59.4);
  expect(world.heroZ).toBeGreaterThan(57.8);
});

test('a driven car stops before a pedestrian', () => {
  const world = createWorld();
  world.walking = false;
  world.carX = -24;
  world.carZ = 57.8;
  world.carYaw = 0;
  const people = [{x: -24, z: 62, health: 1}];
  for (let i = 0; i < 120; i += 1) stepWorld(world, 0, 0, 1, 0, 0, 0, false, 0, false, [], false, people);
  expect(world.carZ).toBeLessThan(59.4);
  expect(world.carZ).toBeGreaterThan(57.8);
});
