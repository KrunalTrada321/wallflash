jest.mock('react-native-mmkv', () => ({
  MMKV: class {
    getString(key) { return mockDisk.get(key); }
    set(key, value) {
      if (mockWriteFailure) throw new Error('write failed');
      mockDisk.set(key, value);
    }
  },
}));

import {boarPose, createAdventure, freshCheckpoint, interaction, LEVEL, resetAdventure, stepAdventure, applyInteraction} from '../src/Games/EscapeToJungle/level';
import {beginLevel, buyHint, grantAdReward, loadEscape, migrateLegacy, saveCheckpoint, useEscapeProgress, utcDay} from '../src/Games/EscapeToJungle/save';

const mockDisk = new Map();
let mockWriteFailure = false;
beforeEach(() => {
  mockDisk.clear();
  mockWriteFailure = false;
  useEscapeProgress.setState({progress: null});
});

function walk(run, x, z) {
  for (let count = 0; count < 1800; count += 1) {
    const dx = x - run.x, dz = z - run.z;
    const distance = Math.hypot(dx, dz);
    if (distance < .07 || run.saved.complete) return;
    stepAdventure(run, dx / distance, dz / distance);
  }
  throw new Error('Blocked at ' + run.x + ', ' + run.z + ' heading to ' + x + ', ' + z);
}
function wait(run, frames) {
  for (let i = 0; i < frames; i += 1) stepAdventure(run, 0, 0);
}

test('clears the whole authored level with movement and interactions, without coins or hints required', () => {
  const run = createAdventure(freshCheckpoint());
  walk(run, 5.9, 6.4);
  walk(run, -2.6, 6.72);
  expect(interaction(run)).toBe('crate');
  applyInteraction(run);
  for (let i = 0; i < 430; i += 1) stepAdventure(run, 0, 1);
  expect(run.saved.gate).toBe(true);
  walk(run, -1.1, 21.3);
  walk(run, 0, 27.7);
  expect(run.saved.checkpoint).toBe(1);

  walk(run, -4.9, 30.2);
  walk(run, 4.55, 33.8);
  expect(interaction(run)).toBe('diverter');
  applyInteraction(run);
  expect(run.saved.detent).toBe(1);
  applyInteraction(run);
  expect(run.saved.detent).toBe(2);
  walk(run, 3.6, 38.2);
  walk(run, .8, 40.4);
  walk(run, -4.1, 41.5);
  expect(interaction(run)).toBe('crank');
  applyInteraction(run);
  expect(run.saved.bridge).toBe(true);
  walk(run, -3.2, 44.7);
  expect(run.saved.coins).toHaveLength(5);
  walk(run, 0, 45.5);
  walk(run, 0, 59.2);
  expect(run.saved.checkpoint).toBe(2);

  walk(run, -4.95, 63.8);
  walk(run, -4.95, 72.1);
  expect(interaction(run)).toBe('root');
  applyInteraction(run);
  wait(run, 30);
  walk(run, -5.1, 77.1);
  walk(run, -8.9, 78.4);
  while (run.time % LEVEL.boar.cycle < 10.93 || run.time % LEVEL.boar.cycle > 12) wait(run, 1);
  walk(run, -5.3, 78.4);
  walk(run, -5.3, 85.2);
  walk(run, 6.3, 88);
  walk(run, 6.3, 98.3);
  expect(run.saved.complete).toBe(true);
});

test('push and pull are reversible, and retry restores a safe checkpoint with solved mechanisms and pickups', () => {
  const run = createAdventure(freshCheckpoint());
  walk(run, LEVEL.crate.x, LEVEL.crate.z + 1.4);
  applyInteraction(run);
  for (let i = 0; i < 30; i += 1) stepAdventure(run, 0, -1);
  expect(run.crateZ).toBeLessThan(LEVEL.crate.z);
  applyInteraction(run, true);
  expect(run.crateZ).toBe(LEVEL.crate.z);
  const river = createAdventure({...freshCheckpoint(), gate: true, checkpoint: 1, coins: ['yard-chain']});
  walk(river, 0, 45.72);
  for (let i = 0; i < 22; i += 1) stepAdventure(river, 0, 1);
  expect(river.cause).toBe('water');
  expect(river.saved.coins).toEqual(['yard-chain']);
  expect(river.saved.gate).toBe(true);
  const trail = createAdventure({...river.saved, bridge: true, detent: 2, checkpoint: 2});
  trail.time = 8;
  const boar = boarPose(trail.time);
  trail.x = boar.x; trail.z = boar.z;
  stepAdventure(trail, 0, 0);
  expect(trail.cause).toBe('boar');
  expect(trail.time).toBe(0);
  expect(trail.z).toBe(LEVEL.checkpoints[2].z);
  resetAdventure(trail, 'restart');
  expect(trail.saved.bridge).toBe(true);
});

test('migrates pending legacy pickups and progress once, preserves original and keeps fresh installs distinct', () => {
  expect(migrateLegacy(undefined).wallet).toBe(15);
  expect(migrateLegacy('{invalid').wallet).toBe(0);
  const raw = JSON.stringify({version: 1, wallet: 40, best: 395, owned: ['ranger', 'amber'], equipped: 'amber',
    adReceipts: {[utcDay()]: ['old']}, settings: {sound: false}, active: {status: 'resume', credited: 3, latest: {coins: 10}}});
  mockDisk.set('progress', raw);
  mockWriteFailure = true;
  expect(() => loadEscape()).toThrow('write failed');
  expect(useEscapeProgress.getState().progress).toBeNull();
  mockWriteFailure = false;
  expect(loadEscape()).toMatchObject({wallet: 47, equipped: 'amber', wallpaper: true, settings: {sound: false}});
  expect(mockDisk.get('progress')).toBe(raw);
  useEscapeProgress.setState({progress: null});
  expect(loadEscape().wallet).toBe(47);
});

test('atomically debits hints and credits pickups, one first clear, and at most three earned ads per UTC day', () => {
  loadEscape();
  const active = beginLevel(false);
  expect(buyHint('yard', 'action')).toBe(false);
  mockWriteFailure = true;
  expect(() => buyHint('yard', 'clue')).toThrow();
  expect(useEscapeProgress.getState().progress.wallet).toBe(15);
  mockWriteFailure = false;
  expect(buyHint('yard', 'clue')).toBe(true);
  expect(buyHint('yard', 'action')).toBe(true);
  expect(buyHint('yard', 'action')).toBe(false);
  expect(useEscapeProgress.getState().progress.wallet).toBe(0);

  const complete = {...active, gate: true, bridge: true, checkpoint: 2, detent: 2,
    coins: LEVEL.coins.map(coin => coin.id), complete: true};
  mockWriteFailure = true;
  expect(() => saveCheckpoint(active.attempt, complete)).toThrow();
  expect(useEscapeProgress.getState().progress.cleared).toEqual([]);
  mockWriteFailure = false;
  expect(saveCheckpoint(active.attempt, complete)).toBe(40);
  expect(saveCheckpoint(active.attempt, complete)).toBe(0);
  const replay = beginLevel(false);
  expect(replay.gate).toBe(false);
  expect(saveCheckpoint(replay.attempt, {...complete, attempt: replay.attempt})).toBe(0);
  expect(useEscapeProgress.getState().progress.wallet).toBe(40);

  const displayDay = new Date('2026-12-26T23:59:59Z');
  expect(grantAdReward(displayDay, 'first')).toBe(true);
  expect(grantAdReward(displayDay, 'first')).toBe(false);
  expect(grantAdReward(displayDay, 'second')).toBe(true);
  expect(grantAdReward(displayDay, 'third')).toBe(true);
  expect(grantAdReward(displayDay, 'fourth')).toBe(false);
  expect(grantAdReward(new Date('2026-12-27T00:00:02Z'), 'fourth')).toBe(true);
  expect(useEscapeProgress.getState().progress.wallet).toBe(160);
});
