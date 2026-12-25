import {AIRPORT_PLANES, districtMall, insideDistrictMall, onAirportRunway} from '../../src/Games/OpenCity/airportDistrict';
import {createWorld, galleriaActivity, interactWithVehicle, restoreLocation, stepWorld, vehicleAtDoor} from '../../src/Games/OpenCity/simulation';
import {createTraffic, updateTraffic} from '../../src/Games/OpenCity/streetLife';

test('a stopped plane can turn and take off away from a marked runway', () => {
  const plane = AIRPORT_PLANES[0];
  const world = createWorld();
  const traffic = createTraffic();
  Object.assign(world, {heroX: plane.x + 2.5, heroZ: plane.z});
  interactWithVehicle(world, traffic);
  Object.assign(world, {carX: -840, carZ: -87, speed: 0});
  const heading = world.carYaw;
  for (let i = 0; i < 30; i += 1) stepWorld(world, 0, 0, 0, 0, 0, 0, false, 1);
  expect(world.carYaw).not.toBe(heading);
  expect(world.speed).toBe(0);
  for (let i = 0; i < 50; i += 1) stepWorld(world, 0, 0, 1, 0, 0, 0, false, 0, true);
  expect(world.altitude).toBeGreaterThan(2);
});

test('an unclaimed airport plane flies a circuit and returns to its stand', () => {
  const traffic = createTraffic();
  const home = AIRPORT_PLANES[2];
  const plane = traffic.find(vehicle => vehicle.vehicle === home.vehicle);
  for (let i = 0; i < 240; i += 1) updateTraffic(traffic, .05, -740, 0, -740, 0, true, undefined, [], 42 + i * .05);
  expect(plane.state).toBe('moving');
  expect(plane.altitude).toBeGreaterThan(10);
  for (let i = 240; i < 660; i += 1) updateTraffic(traffic, .05, -740, 0, -740, 0, true, undefined, [], 42 + i * .05);
  expect(plane).toMatchObject({state: 'parked', x: home.x, z: home.z, altitude: 0});
});

test.each(AIRPORT_PLANES.map(plane => [plane.vehicle, plane]))('%s boards, takes off, lands, and exits on the runway', (id, plane) => {
  const world = createWorld();
  const traffic = createTraffic();
  const parked = traffic.find(vehicle => vehicle.vehicle === id);
  Object.assign(world, {heroX: plane.x + 2.5, heroZ: plane.z});
  interactWithVehicle(world, traffic);
  expect(world.vehicle).toBe(id);
  expect(parked.state).toBe('claimed');
  expect(world.walking).toBe(false);

  for (let i = 0; i < 188; i += 1) stepWorld(world, 0, 0, 1, 0, 0, 0, false, 0, true);
  expect(world.altitude).toBeGreaterThan(1);
  expect(world.carZ).toBeGreaterThan(plane.z + 20);

  for (let i = 0; i < 270; i += 1) stepWorld(world, 0, 0, 0, 1, 0, 0, false, 0, false, [], true);
  expect(world.altitude).toBeLessThan(0.48);
  expect(world.speed).toBeLessThan(2.5);
  expect(onAirportRunway(world.carX, world.carZ)).toBe(true);
  interactWithVehicle(world, traffic);
  expect(world.walking).toBe(true);
});

describe.each(AIRPORT_PLANES.map(plane => [plane.vehicle, plane]))('%s exit', (_id, plane) => {
  test.each([false, true])('exits immediately at speed (airborne: %s)', airborne => {
    const world = createWorld();
    const traffic = createTraffic();
    Object.assign(world, {heroX: plane.x + 2.5, heroZ: plane.z});
    interactWithVehicle(world, traffic);
    expect(world.walking).toBe(false);

    for (let i = 0; i < 188; i += 1) stepWorld(world, 0, 0, 1, 0, 0, 0, false, 0, airborne);
    expect(world.speed).toBeGreaterThan(2.5);
    expect(world.altitude > 1).toBe(airborne);
    const aircraftX = world.carX;
    const aircraftZ = world.carZ;

    interactWithVehicle(world, traffic);
    expect(world.walking).toBe(true);
    expect(world.exitBlocked).toBe(false);
    expect(world.speed).toBe(0);
    expect(Math.hypot(world.heroX - aircraftX, world.heroZ - aircraftZ)).toBeCloseTo(1.9);
    expect(world.verticalSpeed < 0).toBe(airborne);

    for (let i = 0; i < 180; i += 1) stepWorld(world, 0, 0, 0, 0, 0, 0);
    expect(world.lift).toBe(0);
    expect(world.verticalSpeed).toBe(0);
  });
});

test('the passenger jet boards from its nose or wing, including during an active job', () => {
  const world = createWorld();
  const jet = createTraffic().find(vehicle => vehicle.vehicle === 'passengerJet');
  world.mission = 'running';
  Object.assign(world, {heroX: jet.x + 2, heroZ: jet.z + 11.5});
  expect(vehicleAtDoor(world, [jet])).toBe(0);
  Object.assign(world, {heroX: jet.x + 10.5, heroZ: jet.z});
  expect(vehicleAtDoor(world, [jet])).toBe(0);
  jet.altitude = 3;
  expect(vehicleAtDoor(world, [jet])).toBe(-1);
  jet.altitude = 0;
  interactWithVehicle(world, [jet]);
  expect(world.vehicle).toBe('passengerJet');
  expect(world.walking).toBe(false);
});

test('players enter the mall and ride each escalator to the fourth floor', () => {
  const world = createWorld();
  Object.assign(world, {heroX: districtMall.east + 2, heroZ: 53, walkingYaw: -Math.PI / 2});
  for (let i = 0; i < 95; i += 1) stepWorld(world, 0, 0.7, 0, 0, 0, 0);
  expect(insideDistrictMall(world.heroX, world.heroZ)).toBe(true);

  const stairs = districtMall.escalators;
  for (let level = 1; level < districtMall.floors; level += 1) {
    Object.assign(world, {heroX: stairs.upX, heroZ: stairs.north - 1, walkingYaw: 0});
    stepWorld(world, 0, 1, 0, 0, 0, 0);
    expect(world.escalator).toBe(1);
    for (let i = 0; i < 500; i += 1) stepWorld(world, 0, 0, 0, 0, 0, 0);
    expect(world.escalator).toBe(0);
    expect(world.mallLevel).toBe(level);
    expect(world.lift).toBeCloseTo(level * districtMall.floorHeight);
  }

  Object.assign(world, {heroX: stairs.downX, heroZ: stairs.south + 1, walkingYaw: Math.PI});
  stepWorld(world, 0, 1, 0, 0, 0, 0);
  for (let i = 0; i < 500; i += 1) stepWorld(world, 0, 0, 0, 0, 0, 0);
  expect(world.mallLevel).toBe(2);
});

test('falling back to a saved mall visit keeps the correct floor and its activities', () => {
  const world = createWorld();
  const arcade = districtMall.arcade;
  expect(restoreLocation(world, {x: arcade.x, z: arcade.z, yaw: 0, walking: true,
    altitude: arcade.level * districtMall.floorHeight, vehicle: 'ferrari'}, false)).toBe(true);
  expect(world.mallLevel).toBe(arcade.level);
  expect(galleriaActivity(world)).toBe('arcade');
});
