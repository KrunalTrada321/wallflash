import {BIKES, BIKE_IDS, bikeTelemetry} from '../../src/Games/OpenCity/bikes';
import {createWorld, restoreLocation, stepWorld, toggleVehicle} from '../../src/Games/OpenCity/simulation';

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

test('lean scales with speed, reverses with steering, and settles while stopped', () => {
  expect(bikeTelemetry('superbike', 0, 1).lean).toBeCloseTo(0);
  expect(bikeTelemetry('superbike', 20, 1).lean).toBeLessThan(0);
  expect(bikeTelemetry('superbike', 20, -1).lean).toBeGreaterThan(0);
  expect(bikeTelemetry('superbike', 20, 1).rpm).toBeLessThanOrEqual(1);
});
