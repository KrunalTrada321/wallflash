jest.mock('react-native-mmkv', () => ({MMKV: jest.fn()}));

import {CITY_LIGHTS, cityLightCycle, defaultGraphics, frameDelta, MAX_FRAME_DELTA, selectCrowd} from '../../src/Games/OpenCity/runtime';
import {decodeLocation, decodeProgress} from '../../src/Games/OpenCity/progress';
import {createWorld, SIMULATION_STEP, startCampaign, stepWorld} from '../../src/Games/OpenCity/simulation';

test('caps physics recovery and ignores invalid timestamps and resume gaps', () => {
  expect(frameDelta(1 / 120)).toBe(1 / 120);
  expect(frameDelta(1 / 30)).toBe(1 / 30);
  expect(frameDelta(0.2)).toBe(MAX_FRAME_DELTA);
  expect(frameDelta(0.3)).toBe(MAX_FRAME_DELTA);
  expect(frameDelta(60)).toBe(MAX_FRAME_DELTA);
  expect(frameDelta(60, true)).toBe(0);
  expect(frameDelta(1 / 60, true)).toBe(0);
  for (const seconds of [0, -1, NaN, Infinity]) {
    expect(frameDelta(seconds)).toBe(0);
  }
});

test('the lighting cycle eases into darkness and returns smoothly to dawn', () => {
  expect(cityLightCycle(175)).toEqual({phase: 1, nextPhase: 2, blend: 0});
  expect(cityLightCycle(177.5)).toEqual({phase: 1, nextPhase: 2, blend: 0.5});
  expect(cityLightCycle(180)).toEqual({phase: 2, nextPhase: 0, blend: 0});
  expect(CITY_LIGHTS[2].sky).toEqual([0, 0, 0]);
  expect(CITY_LIGHTS[2].intensity).toBeGreaterThan(0);
  expect(CITY_LIGHTS[2].intensity).toBeLessThan(CITY_LIGHTS[1].intensity);
  expect(cityLightCycle(267.5)).toEqual({phase: 2, nextPhase: 0, blend: 0.5});
  expect(cityLightCycle(270)).toEqual({phase: 0, nextPhase: 1, blend: 0});
});

test('walking and mission timing agree across 30, 60, and 120 Hz rendering', () => {
  const worlds = [30, 60, 120].map(rate => {
    const world = createWorld();
    startCampaign(world, 'checkpoint', 1, 0, 90);
    let accumulator = 0;
    for (let frame = 0; frame < rate * 2; frame += 1) {
      accumulator += frameDelta(1 / rate);
      while (accumulator >= SIMULATION_STEP) {
        stepWorld(world, 0, 1, 0, 0, 0, 0);
        accumulator -= SIMULATION_STEP;
      }
    }
    return world;
  });
  expect(worlds[0].remaining).toBeCloseTo(88, 8);
  for (const world of worlds) {
    expect(world.heroX).toBeCloseTo(worlds[0].heroX, 8);
    expect(world.heroZ).toBeCloseTo(worlds[0].heroZ, 8);
    expect(world.remaining).toBeCloseTo(worlds[0].remaining, 8);
  }
});

test('starts low memory devices in performance mode and preserves saved choices', () => {
  const gb = 1024 ** 3;
  expect(defaultGraphics(true, 8 * gb)).toBe('performance');
  expect(defaultGraphics(false, 3 * gb)).toBe('performance');
  expect(defaultGraphics(false, 4 * gb)).toBe('balanced');
  expect(defaultGraphics(false, -1)).toBe('balanced');
  expect(decodeProgress(undefined, 'performance').graphics).toBe('performance');
  expect(decodeProgress('{}', 'performance').graphics).toBe('performance');
  expect(decodeProgress('{broken', 'performance').graphics).toBe('performance');
  expect(decodeProgress('{"graphics":"balanced"}', 'performance').graphics).toBe('balanced');
  expect(decodeProgress('{"graphics":"performance"}', 'balanced').graphics).toBe('performance');
});

test('saved road positions can be restored on the North Harbor extension', () => {
  const location = {x: 40, z: -270, yaw: 0, altitude: 0, walking: false, vehicle: 'ferrari'};
  expect(decodeLocation(JSON.stringify(location))).toEqual(location);
  expect(decodeLocation(JSON.stringify({...location, x: -600}))).toBeNull();
});

function crowdState(count, capacity = 4) {
  return {
    visible: Array(count).fill(false), slots: Array(capacity).fill(-2),
    candidates: Array(capacity).fill(-1), distances: Array(capacity).fill(Infinity),
  };
}

function select(people, state, x = 0, range = 100, perModel = 2) {
  selectCrowd(people, x, 0, range, perModel, state.visible, state.slots, state.candidates, state.distances);
}

test('keeps nearby pedestrians and restores distant pedestrians when the camera turns', () => {
  const people = [-5, -25, 25].map(x => ({x, z: 0}));
  const state = crowdState(people.length);
  const selectFrom = target => selectCrowd(people, 0, 0, 43, 2, state.visible, state.slots,
    state.candidates, state.distances, 2, 4, [0, 2, 0], target);

  selectFrom([5, 2, 0]);
  expect(state.visible).toEqual([true, false, true]);
  selectFrom([-5, 2, 0]);
  expect(state.visible).toEqual([true, true, false]);
  selectFrom([0, -5, 0]);
  expect(state.visible).toEqual([true, true, true]);
});

test('selects the nearest people within each model budget and retains their slots', () => {
  const people = [40, 35, 5, 7, 3, 4, 130, 140].map(x => ({x, z: 0}));
  const state = crowdState(people.length);
  Object.defineProperty(state.visible, 'fill', {value: undefined});
  Object.defineProperty(state.slots, 'includes', {value: undefined});
  select(people, state);
  expect(state.slots).toEqual([4, 5, 2, 3]);
  const originalSlots = [...state.slots];
  select(people, state, 1);
  expect(state.slots).toEqual(originalSlots);
  expect(state.visible.filter(Boolean)).toHaveLength(4);
  expect(state.slots.every((index, slot) => index % 2 === slot % 2)).toBe(true);
});

test('evicts distant actors, shrinks budgets, and reuses buffers without stale selections', () => {
  const people = [1, 2, 3, 4, 60, 61, 62, 63].map(x => ({x, z: 0}));
  const state = crowdState(people.length);
  const buffers = {...state};
  select(people, state, 0, 10);
  select(people, state, 60, 10, 1);
  expect(state.visible).toEqual([false, false, false, false, true, true, false, false]);
  expect(state.slots.filter(index => index >= 0).sort()).toEqual([4, 5]);
  select(people, state, 200, 10, 1);
  expect(state.visible.some(Boolean)).toBe(false);
  expect(state.slots.every(index => index < 0)).toBe(true);
  for (const key of Object.keys(buffers)) expect(state[key]).toBe(buffers[key]);
});

test('visibility hysteresis keeps a nearly tied actor from popping between models', () => {
  const people = [{x: 10, z: 0}, {x: 500, z: 0}, {x: 11, z: 0}];
  const state = crowdState(people.length, 2);
  state.visible[2] = true;
  state.slots[0] = 2;
  select(people, state, 0, 100, 1);
  expect(state.slots[0]).toBe(2);
  people[0].x = 1;
  select(people, state, 0, 100, 1);
  expect(state.slots[0]).toBe(0);
});

test('crowd selection matches distance ordering while moving and changing detail', () => {
  const people = Array.from({length: 160}, (_, index) => ({
    x: Math.sin(index * 1.7) * 90, z: Math.cos(index * 2.3) * 90,
  }));
  const state = crowdState(people.length, 24);
  for (let frame = 0; frame < 100; frame += 1) {
    const x = Math.sin(frame * 0.1) * 80;
    const z = Math.cos(frame * 0.15) * 80;
    const budget = frame % 3 === 0 ? 6 : 12;
    const ordered = people.map((person, index) => {
      const distance = (person.x - x) ** 2 + (person.z - z) ** 2;
      return {index, distance, score: distance - (state.visible[index] ? 32 : 0)};
    }).filter(item => item.distance < 51 ** 2).sort((a, b) => a.score - b.score);
    const expected = [0, 1].flatMap(side => ordered.filter(item => item.index % 2 === side)
      .slice(0, budget).map(item => item.index)).sort((a, b) => a - b);
    selectCrowd(people, x, z, 51, budget, state.visible, state.slots, state.candidates, state.distances);
    expect(state.slots.filter(index => index >= 0).sort((a, b) => a - b)).toEqual(expected);
  }
});
