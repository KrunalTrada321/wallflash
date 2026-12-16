import {createWorld, stepWorld} from '../../src/Games/OpenCity/simulation';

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
