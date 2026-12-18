import {BIKES, BIKE_IDS, bikeTelemetry} from '../../src/Games/OpenCity/bikes';
import {createWorld, interactWithVehicle, restoreLocation, SIMULATION_STEP, startNitro, stepWorld, toggleVehicle} from '../../src/Games/OpenCity/simulation';
import {createTraffic, updateTraffic} from '../../src/Games/OpenCity/streetLife';

function ride(id) {
  const world = createWorld();
  restoreLocation(world, {x: -24, z: 57.8, yaw: Math.PI / 2, walking: false, vehicle: id, altitude: 0}, true);
  return world;
}

test.each(BIKE_IDS)('%s uses the existing stop-and-exit flow and can be entered again', id => {
  const world = ride(id);
  expect(world.walking).toBe(false);
  expect(world.roadLength).toBe(BIKES[id].length);
  toggleVehicle(world);
  expect(world.walking).toBe(true);
  toggleVehicle(world);
  expect(world.walking).toBe(false);
});

test('superbike accelerates faster than a car and bike charge stays usable', () => {
  const bike = ride('superbike');
  const car = ride('ferrari');
  for (let i = 0; i < 30; i += 1) {
    stepWorld(bike, 0, 0, 1, 0, 0, 0);
    stepWorld(car, 0, 0, 1, 0, 0, 0);
  }
  expect(bike.speed).toBeGreaterThan(car.speed);
  expect(bike.bikeCharge).toBeLessThan(1);
  expect(bike.bikeCharge).toBeGreaterThan(0);
});

test('the rider leans toward the turn and sits upright while stopped', () => {
  expect(bikeTelemetry('superbike', 0, 1).lean).toBeCloseTo(0);
  expect(bikeTelemetry('superbike', 20, 1).lean).toBeGreaterThan(0);
  expect(bikeTelemetry('superbike', 20, -1).lean).toBeLessThan(0);
  expect(bikeTelemetry('superbike', 20, 1).rpm).toBeLessThanOrEqual(1);
});

test('a parked sport bike is available near spawn and a moving rider can be stopped and taken', () => {
  const world = createWorld();
  const traffic = createTraffic();
  const parked = traffic.find(car => car.vehicle === 'apexBike' && car.state === 'parked');
  const rider = traffic.find(car => car.vehicle === 'superbike' && car.state === 'moving');
  expect(Math.hypot(world.heroX - parked.x, world.heroZ - parked.z)).toBeLessThan(15);
  const initialX = rider.x;
  updateTraffic(traffic, 0.1, -200, -200, world.carX, world.carZ, true);
  expect(rider.x).toBeGreaterThan(initialX);

  world.heroX = rider.x + 1.1;
  world.heroZ = rider.z + 1.2;
  for (let i = 0; i < 16; i += 1) updateTraffic(traffic, 0.05, world.heroX, world.heroZ, world.carX, world.carZ, true);
  expect(rider.speed).toBeLessThan(2.3);
  interactWithVehicle(world, [rider]);
  expect(world.vehicle).toBe('superbike');
  expect(world.walking).toBe(false);
  expect(rider.state).toBe('claimed');
});

test('sport-bike boost adds acceleration and speed beyond its normal top end', () => {
  const bike = ride('apexBike');
  Object.assign(bike, {carX: 0, carZ: -210, carYaw: 0, speed: BIKES.apexBike.speed});
  expect(startNitro(bike)).toBe(true);
  for (let i = 0; i < 15; i += 1) stepWorld(bike, 0, 0, 0, 0, 0, 0);
  expect(bike.boosting).toBe(true);
  expect(bike.speed).toBeGreaterThan(BIKES.apexBike.speed + 8);
  expect(bike.nitro).toBeLessThan(1);
});

test.each(['ferrari', 'apexBike'])('%s boosts for exactly four seconds', vehicle => {
  const world = createWorld();
  expect(restoreLocation(world, {
    x: -595, z: 185, yaw: -Math.PI / 2, walking: false, vehicle, altitude: 0,
  }, true)).toBe(true);
  expect(startNitro(world)).toBe(true);
  const fourSeconds = 4 / SIMULATION_STEP;
  for (let frame = 0; frame < fourSeconds; frame += 1) {
    stepWorld(world, 0, 0, 1, 0, 0, 0);
    expect(world.boosting).toBe(true);
  }
  expect(world.boostTicks).toBe(0);
  stepWorld(world, 0, 0, 1, 0, 0, 0);
  expect(world.boosting).toBe(false);
});
