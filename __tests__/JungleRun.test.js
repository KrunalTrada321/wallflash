jest.mock('react-native-mmkv', () => ({
  MMKV: class {
    getString() { return undefined; }
    set() {}
  },
}));

const runner = require('../src/Games/JungleRun/runner');
const progress = require('../src/Games/JungleRun/progress');
const defaults = progress.useJungleProgress.getState();

beforeEach(() => {
  progress.useJungleProgress.setState(defaults, true);
});

const runStart = {id: 'test', mode: 'endless', day: runner.dateKey(), seed: 16421, distance: 0, coins: 0, continues: 0};

test('seeded routes repeat and ordinary obstacle rows have a clear lane', () => {
  for (let i = 0; i < 240; i++) {
    const segment = runner.segmentAt(runStart.seed, i);
    expect(segment).toEqual(runner.segmentAt(runStart.seed, i));
    const rows = [...new Set(segment.hazards.map(hazard => hazard.offset))];
    for (const row of rows) {
      expect(new Set(segment.hazards.filter(hazard => hazard.offset === row).map(hazard => hazard.lane)).size).toBeLessThan(3);
    }
  }
  expect(runner.segmentAt(runStart.seed, 4).fork).toBe(true);
  expect(runner.segmentAt(runStart.seed, 9).zone).toBe('ruins');
});

test('a pickup settles only once in the collision window', () => {
  const run = runner.createRun(runStart);
  for (let i = 0; i < 49; i++) runner.stepRun(run, runStart, runner.STEP);
  expect(run.coins).toBe(1);
  expect(run.pickupMask).toBe(1);
});

test('the tutorial root needs a jump and stops a grounded player', () => {
  const start = {...runStart, mode: 'tutorial', distance: runner.SEGMENT_LENGTH + 11.4};
  const grounded = runner.createRun(start);
  const jumping = runner.createRun(start);
  runner.applyMove(jumping, 'jump');
  for (let i = 0; i < 28; i++) {
    runner.stepRun(grounded, start, runner.STEP);
    runner.stepRun(jumping, start, runner.STEP);
  }
  expect(grounded.collision).toBe('root');
  expect(jumping.collision).toBeNull();
});

test('a slide queued just before landing starts after the jump', () => {
  const run = runner.createRun(runStart);
  run.jump = .11;
  runner.applyMove(run, 'slide');
  expect(run.slide).toBe(0);
  for (let i = 0; i < 8; i++) runner.stepRun(run, runStart, runner.STEP);
  expect(run.jump).toBe(0);
  expect(run.slide).toBeGreaterThan(.8);
  expect(run.bufferedMove).toBeNull();
});

function approachEncounter(kind, lead = 2) {
  for (let index = 3; index < 90; index++) {
    const hazard = runner.segmentAt(runStart.seed, index).hazards.find(item => item.kind === kind);
    if (!hazard) continue;
    const at = index * runner.SEGMENT_LENGTH + hazard.offset;
    const start = {...runStart, distance: at - lead};
    const run = runner.createRun(start);
    run.lane = hazard.lane;
    run.x = hazard.lane * runner.LANE_WIDTH;
    return {start, run, at};
  }
  throw new Error(`Missing seeded encounter: ${kind}`);
}

function advanceTo({start, run}, distance) {
  while (!run.collision && run.distance < distance) runner.stepRun(run, start, runner.STEP);
}

test.each([['rubble', 'jump'], ['fire', 'jump'], ['vines', 'slide']])(
  '%s stops a standing runner and can be cleared by %s', (kind, move) => {
    const standing = approachEncounter(kind, 3);
    advanceTo(standing, standing.at);
    expect(standing.run.collision).toBe(kind);
    const clearing = approachEncounter(kind, 3);
    runner.applyMove(clearing.run, move);
    advanceTo(clearing, clearing.at);
    expect(clearing.run.collision).toBeNull();
  },
);

test('the rope catches a jumping runner, grants elevated coins and releases before the next segment', () => {
  const grounded = approachEncounter('rope', 3);
  advanceTo(grounded, grounded.at);
  expect(grounded.run.collision).toBe('rope');
  const crossing = approachEncounter('rope', 3);
  runner.applyMove(crossing.run, 'jump');
  advanceTo(crossing, crossing.at + 4);
  expect(crossing.run.swing).toBeGreaterThan(0);
  expect(crossing.run.height).toBeGreaterThan(1);
  advanceTo(crossing, crossing.at + 9.5);
  expect(crossing.run.collision).toBeNull();
  expect(crossing.run.swing).toBe(0);
  expect(crossing.run.coins).toBeGreaterThanOrEqual(4);
});

test('the moving floodgate blocks a standing runner at a height that allows a slide', () => {
  for (const sliding of [false, true]) {
    const crossing = approachEncounter('gate', .01);
    crossing.run.time = (Math.PI / 2 - crossing.run.segment.index * .73 + Math.PI * 20) / 2.25;
    if (sliding) runner.applyMove(crossing.run, 'slide');
    advanceTo(crossing, crossing.at);
    expect(crossing.run.collision).toBe(sliding ? null : 'gate');
  }
});

test('a paid continue survives recovery, rejects duplicate spends, and does not re-credit pickups', () => {
  const first = progress.startRun('endless');
  progress.saveRun(first, {distance: 35, coins: 40}, 'failed');
  progress.grantAdCoins(new Date(), 'video');
  const resumed = progress.buyContinue();
  expect(resumed.distance).toBeGreaterThan(35);
  expect(progress.buyContinue()).toBeNull();
  expect(progress.useJungleProgress.getState().wallet).toBe(65);
  progress.saveRun(resumed, {distance: resumed.distance + 4, coins: 43});
  progress.recoverRun();
  const restored = progress.useJungleProgress.getState().active;
  expect(restored.status).toBe('resume');
  expect(restored.coins).toBe(43);
  expect(progress.useJungleProgress.getState().wallet).toBe(65);
  progress.saveRun(restored, {distance: restored.distance + 17, coins: 47}, 'failed');
  progress.saveRun(restored, {distance: restored.distance + 17, coins: 47}, 'failed');
  expect(progress.useJungleProgress.getState().wallet).toBe(72);
});

test('reward callbacks are idempotent and the daily cap holds', () => {
  const now = new Date();
  for (const id of ['a', 'a', 'b', 'c', 'd']) progress.grantAdCoins(now, id);
  expect(progress.useJungleProgress.getState().wallet).toBe(300);
  expect(progress.useJungleProgress.getState().adReceipts[runner.dateKey(now)]).toEqual(['a', 'b', 'c']);
});

test('a daily challenge credits once and Daily Trail never offers a continue', () => {
  const daily = progress.startRun('daily');
  progress.saveRun(daily, {distance: 275, coins: 80}, 'failed');
  expect(progress.useJungleProgress.getState().wallet).toBe(155);
  expect(progress.buyContinue()).toBeNull();
  const next = progress.startRun('daily');
  expect(next.seed).toBe(daily.seed);
  progress.saveRun(next, {distance: 120, coins: 10}, 'failed');
  expect(progress.useJungleProgress.getState().wallet).toBe(165);
});
