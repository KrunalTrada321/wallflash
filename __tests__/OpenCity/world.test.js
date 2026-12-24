jest.mock('react-native-mmkv', () => ({
  MMKV: jest.fn(() => {
    const values = new Map();
    const listeners = new Set();
    return {
      getString: key => values.get(key),
      set: (key, value) => {
        values.set(key, value);
        listeners.forEach(listener => listener(key));
      },
      addOnValueChangedListener: listener => {
        listeners.add(listener);
        return {remove: () => listeners.delete(listener)};
      },
    };
  }),
}));

import {createWorld, dispatchVehicle, freeSpace, groundHeight, jump, restoreLocation, startCampaign, stepWorld, pointClearOfVehicles, startDelivery, toggleVehicle} from '../../src/Games/OpenCity/simulation';
import {
  buyEngineUpgrade, creditRewardedAd, decodeLocation, decodeProgress, equipOutfit, initialProgress,
  purchaseOutfit, readProgress, saveProgress, watchProgress,
} from '../../src/Games/OpenCity/progress';

import {createPeople, createTraffic, updatePerson} from '../../src/Games/OpenCity/streetLife';
import {findStreetRoute, LANDMARKS} from '../../src/Games/OpenCity/navigation';
import highlands from '../../src/Games/OpenCity/highlands.json';
import expansion from '../../src/Games/OpenCity/expansion.json';
import {CAMPAIGN} from '../../src/Games/OpenCity/campaign';
import city from '../../src/Games/OpenCity/waterfront.json';

test('reopening the wallet restores earned coins, purchased outfits and the equipped outfit', () => {
  const first = creditRewardedAd(initialProgress, '2026-12-17', 'ad-1');
  const earned = creditRewardedAd(first, '2026-12-17', 'ad-2');
  expect(equipOutfit(earned, 'track')).toBe(earned);
  const bought = purchaseOutfit(earned, 'track');
  expect(purchaseOutfit(bought, 'track')).toBe(bought);
  const updateWallet = jest.fn();
  const subscription = watchProgress(updateWallet, 'balanced');
  saveProgress(equipOutfit(bought, 'track'));
  subscription.remove();

  const restored = readProgress();
  expect(restored.cash).toBe(100);
  expect(restored.ownedOutfits).toEqual(['original', 'track']);
  expect(restored.equippedOutfit).toBe('track');
  expect(updateWallet).toHaveBeenCalledWith(restored);
  expect(creditRewardedAd(restored, '2026-12-17', 'ad-2')).toBe(restored);
});

test('older saves keep their coin balance and receive the original outfit', () => {
  expect(decodeProgress('{"version":1,"cash":480}')).toMatchObject({
    cash: 480,
    ownedOutfits: ['original'],
    equippedOutfit: 'original',
  });
});
const location = {x: -24, z: 57.8, yaw: 0, walking: true, vehicle: 'ferrari', altitude: 0};

test.each([null, location])('keeps Marina Row traffic light at entry (saved location: %j)', saved => {
  const world = createWorld();
  if (saved) expect(restoreLocation(world, saved, false)).toBe(true);
  const distanceToPlayer = ({x, z}) => Math.hypot(x - world.heroX, z - world.heroZ);

  expect(createPeople().filter(person => distanceToPlayer(person) < 51).length).toBeLessThanOrEqual(14);
  expect(createTraffic().filter(vehicle => distanceToPlayer(vehicle) < 45).length).toBeLessThanOrEqual(3);
});

test.each(['Foundry Row', 'Cypress Row', 'Breakwater', 'Railyard', 'West Depot', 'North Harbor', 'Hillview'])(
  '%s has pedestrians on walkable land', name => {
    const {minX, maxX, minZ, maxZ} = city.districts.find(district => district.name === name);
    const residents = createPeople().filter(person => person.x > minX && person.x < maxX &&
      person.z > minZ && person.z < maxZ && freeSpace(person.x, person.z, 0.3));
    expect(residents.length).toBeGreaterThanOrEqual(2);
  },
);

test('the city routes, ground collision and saved locations include both extensions', () => {
  const west = expansion.waypoints[0];
  const east = expansion.waypoints[1];
  expect(freeSpace(west.x, west.z, 1.2)).toBe(true);
  expect(freeSpace(130, 110, 1.2)).toBe(true);
  expect(freeSpace(130, 96, 1.2)).toBe(false);
  expect(groundHeight(east.x, east.z)).toBe(0.18);
  expect(decodeLocation(JSON.stringify({...location, x: east.x, z: east.z}))).toMatchObject({x: east.x, z: east.z});
  const route = findStreetRoute({x: -384, z: -110}, east, false, false);
  expect(route.some(point => point.x > 84 && point.x < 184 && point.z === 110)).toBe(true);
  expect(route.at(-1)).toEqual(east);
});

test('holding ascent allows forward and sideways flight over the waterfront', () => {
  const world = createWorld();
  Object.assign(world, {heroX: 70, heroZ: 110, heroYaw: Math.PI / 2, walkingYaw: Math.PI / 2, lift: 8});
  for (let frame = 0; frame < 180; frame += 1) stepWorld(world, 0, 1, 0, 0, 0, 0, false, 0, true);
  expect(world.heroX).toBeGreaterThan(94);
  expect(world.swimming).toBe(false);
  const z = world.heroZ;
  for (let frame = 0; frame < 90; frame += 1) stepWorld(world, 1, 0, 0, 0, 0, 0, false, 0, true);
  expect(world.heroZ).toBeGreaterThan(z + 9);
});

test('calling a bike from the coast places it near the player and keeps the player on foot', () => {
  const world = createWorld();
  const coast = city.coast.road[48];
  world.heroX = coast.x;
  world.heroZ = coast.z;

  expect(dispatchVehicle(world, 'superbike', [])).toBe(true);
  expect(world.walking).toBe(true);
  expect(world.vehicle).toBe('superbike');
  expect(Math.hypot(world.carX - coast.x, world.carZ - coast.z)).toBeLessThan(45);
});

test('retired bikes refund the original prices once and preserve a saved player position', () => {
  const previous = {...initialProgress, cash: 15, owned: ['ferrari', 'scooter', 'naked', 'naked', 'cruiser', 'cometBike']};
  const migrated = decodeProgress(JSON.stringify(previous));
  expect(migrated.owned).toEqual(['ferrari', 'cometBike']);
  expect(migrated.cash).toBe(1865);
  expect(decodeProgress(JSON.stringify(migrated)).cash).toBe(1865);
  expect(decodeLocation(JSON.stringify({...location, vehicle: 'scooter', walking: false})))
    .toMatchObject({x: location.x, z: location.z, vehicle: 'ferrari', walking: true});
});

test('the highlands use the rendered terrain triangles and connect to the city GPS', () => {
  const i = 6;
  const j = 12;
  const x = highlands.west + (i + 0.25) * highlands.step;
  const z = highlands.north + (j + 0.25) * highlands.step;
  const [a, b] = highlands.heights[j].slice(i, i + 2);
  const c = highlands.heights[j + 1][i];
  expect(groundHeight(x, z)).toBeCloseTo(a * 0.5 + (b + c) * 0.25);
  expect(groundHeight(x, z)).toBeGreaterThan(25);
  const destination = LANDMARKS.find(place => place.id === 'pine-pass');
  const route = findStreetRoute({x: -384, z: 165}, destination, false, false);
  expect(route.length).toBeGreaterThan(10);
  expect(route.at(-1)).toEqual(destination);
});

test('Highland Run launches its loaner and completes through the normal simulation', () => {
  const world = createWorld();
  const race = CAMPAIGN['highland-run'];
  startCampaign(world, 'highland-run', 1, 0, race.seconds);
  expect(world.vehicle).toBe(race.loaner);
  expect(world.walking).toBe(false);
  for (const objective of race.objectives) {
    expect(freeSpace(objective.x, objective.z, 2)).toBe(true);
    world.carX = objective.x;
    world.carZ = objective.z;
    stepWorld(world, 0, 0, 0, 0, 0, 0);
  }
  expect(world.mission).toBe('delivered');
});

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

test.each([false, true])('a player stops at a traffic vehicle with auto-run set to %s', autoRun => {
  const world = createWorld();
  world.heroX = -24;
  world.heroZ = 57.8;
  world.walkingYaw = 0;
  const traffic = [{x: -24, z: 62, yaw: 0, length: 4.56, state: 'parked'}];
  for (let i = 0; i < 120; i += 1) stepWorld(world, 0, autoRun ? 0 : 1, 0, 0, 0, 0, autoRun, 0, false, traffic);
  expect(world.heroZ).toBeLessThan(59.4);
  expect(world.heroZ).toBeGreaterThan(57.8);
  expect(world.heroX).toBe(-24);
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

test('a fast-moving car knocks an adult pedestrian aside and continues moving', () => {
  const world = createWorld();
  Object.assign(world, {walking: false, carX: -24, carZ: 57.8, carYaw: 0, speed: 14});
  const pedestrian = createPeople()[0];
  Object.assign(pedestrian, {x: -24, z: 62.4});
  for (let i = 0; i < 16; i += 1) {
    stepWorld(world, 0, 0, 1, 0, 0, 0, false, 0, false, [], false, [pedestrian]);
    updatePerson(pedestrian, 0, 1 / 60, world.carX, world.carZ, false, i / 60);
  }
  expect(world.carZ).toBeGreaterThan(61);
  expect(pedestrian.impact.lift).toBeGreaterThan(0);
  expect(pedestrian.z).toBeGreaterThan(62.4);
});

test('holding lift allows forward and strafe input together', () => {
  const world = createWorld();
  Object.assign(world, {heroX: -30, heroZ: 55, walkingYaw: 0});
  expect(jump(world)).toBe(true);
  for (let i = 0; i < 60; i += 1) stepWorld(world, 0.65, 0.75, 0, 0, 0, 0, false, 0, true);
  expect(world.heroX).toBeLessThan(-33);
  expect(world.heroZ).toBeGreaterThan(59);
  expect(world.lift).toBeGreaterThan(3);
});

test('landing on a rooftop supports standing, jumping, and reopening the save', () => {
  const {x, z, height} = city.buildings[0];
  const world = createWorld();
  const rooftop = height + 0.33 - groundHeight(x, z);
  Object.assign(world, {heroX: x, heroZ: z, lift: rooftop + 4});
  for (let i = 0; i < 120; i += 1) stepWorld(world, 0, 0, 0, 0, 0, 0);
  expect(world.lift).toBeCloseTo(rooftop);
  expect(world.verticalSpeed).toBe(0);
  expect(jump(world)).toBe(true);
  const saved = decodeLocation(JSON.stringify({...location, x, z, altitude: rooftop}));
  const reloaded = createWorld();
  expect(restoreLocation(reloaded, saved, true)).toBe(true);
  expect(reloaded.lift).toBeCloseTo(rooftop);
});

test('the coastal road connects to the existing city map and accepts saved locations', () => {
  const point = city.coast.road[25];
  const route = findStreetRoute({x: 64, z: 165}, {...point, id: 'test-coast', name: 'Coast', icon: 'flag-outline'}, false, false);
  expect(route.some(({z}) => z > city.coast.startZ)).toBe(true);
  expect(route[route.length - 1]).toMatchObject(point);
  expect(decodeLocation(JSON.stringify({...location, ...point}))).toMatchObject(point);
});

test.each([0, 28])('a helicopter can be exited immediately at %p metres off the helipad', altitude => {
  const world = createWorld();
  Object.assign(world, {vehicle: 'helicopter', walking: false, carX: -24, carZ: 55, carYaw: 0, altitude, speed: 13});
  toggleVehicle(world);
  expect(world.walking).toBe(true);
  expect(world.exitBlocked).toBe(false);
  expect(world.heroX).not.toBe(world.carX);
  expect(world.lift).toBeGreaterThanOrEqual(altitude);
  if (altitude) {
    expect(world.verticalSpeed).toBeLessThan(0);
    const exitHeight = world.lift;
    stepWorld(world, 0, 0, 0, 0, 0, 0);
    expect(world.lift).toBeLessThan(exitHeight);
    expect(world.altitude).toBeLessThan(altitude);
  }
});
