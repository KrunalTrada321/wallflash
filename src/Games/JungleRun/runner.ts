export const SEGMENT_LENGTH = 26;
export const LANE_WIDTH = 1.62;
export const STEP = 1 / 60;
export const JUMP_SECONDS = .94;
export const SLIDE_SECONDS = .93;
export const TUTORIAL_DISTANCE = 3 * SEGMENT_LENGTH;

export type Mode = 'endless' | 'daily' | 'tutorial';
export type Move = 'left' | 'right' | 'jump' | 'slide';
export type HazardKind = 'root' | 'beam' | 'gap' | 'block' | 'rubble' | 'vines' | 'fire' | 'rope' | 'gate';
const SWING_DISTANCE = 8.8;
type Hazard = {lane: number; offset: number; kind: HazardKind};
type Pickup = {lane: number; offset: number; height: number};
export type Segment = {index: number; zone: 'canopy' | 'ruins'; fork: boolean; hazards: Hazard[]; pickups: Pickup[]};
export type RunStart = {id: string; mode: Mode; day: string; seed: number; distance: number; coins: number; continues: number};
export type Run = {
  distance: number; coins: number; lane: number; x: number; jump: number; slide: number; height: number;
  time: number; pickupMask: number; segment: Segment; collision: HazardKind | null; completed: boolean;
  bufferedMove: 'jump' | 'slide' | null; bufferSeconds: number; swing: number;
};

export function gateRise(time: number, index: number) {
  'worklet';
  return 1.55 * (.5 + .5 * Math.cos(time * 2.25 + index * .73));
}

export function encounterHint(run: Run): string | undefined {
  'worklet';
  if (run.swing > 0) return 'Rope swing  ·  Follow the coin trail';
  const local = run.distance % SEGMENT_LENGTH;
  for (const hazard of run.segment.hazards) {
    const ahead = hazard.offset - local;
    if (ahead < 0 || ahead > 9) continue;
    switch (hazard.kind) {
      case 'rubble': return 'Fallen stones  ·  Swipe up to jump';
      case 'vines': return 'Low vines  ·  Swipe down to slide';
      case 'fire': return 'Fire vent  ·  Jump or change lanes';
      case 'rope': return 'Broken trail  ·  Jump to grab the rope';
      case 'gate': return 'Floodgate  ·  Slide when it rises or change lanes';
    }
  }
}

export function segmentAt(seed: number, index: number, tutorial = false): Segment {
  'worklet';
  const fork = !tutorial && index % 6 === 4;
  const zone = !tutorial && Math.floor(index / 9) % 2 === 1 ? 'ruins' : 'canopy';
  const bits = Math.imul(seed ^ (index + 1), 0x45d9f3b);
  const mixed = (Math.imul(bits ^ (bits >>> 16), 0x45d9f3b) >>> 0);
  const lane = mixed % 3 - 1;
  const hazards: Hazard[] = [];
  const pickups: Pickup[] = [];
  if (tutorial) {
    if (index === 0) hazards.push({lane: 0, offset: 15, kind: 'block'});
    if (index === 1) hazards.push({lane: -1, offset: 14, kind: 'root'}, {lane: 0, offset: 14, kind: 'root'}, {lane: 1, offset: 14, kind: 'root'});
    if (index === 2) hazards.push({lane: -1, offset: 14, kind: 'beam'}, {lane: 0, offset: 14, kind: 'beam'}, {lane: 1, offset: 14, kind: 'beam'});
    for (let i = 0; i < 6; i++) pickups.push({lane: index === 0 && i > 1 ? -1 : 0, offset: 6 + i * 2.8, height: index === 1 && i === 3 ? 1.3 : 0.58});
  } else if (fork) {
    hazards.push({lane: 0, offset: 7.6, kind: 'block'}, {lane: 1, offset: 17, kind: 'root'});
    for (let i = 0; i < 4; i++) pickups.push({lane: -1, offset: 8 + i * 3.1, height: 0.58});
    for (let i = 0; i < 8; i++) pickups.push({lane: 1, offset: 7 + i * 2, height: i === 5 ? 1.35 : 0.58});
  } else {
    const kind = (mixed >>> 10) & 3;
    const obstacle: HazardKind = index > 2 && index % 7 === 3 ? 'rope' :
      index > 2 && index % 3 !== 0
        ? zone === 'ruins' ? (kind < 2 ? 'fire' : 'gate') : (kind < 2 ? 'rubble' : 'vines')
        : kind === 0 ? 'root' : kind === 1 ? 'beam' : kind === 2 ? 'gap' : 'block';
    if (index > 0) hazards.push({lane, offset: 13, kind: obstacle});
    if (index > 3 && ((mixed >>> 6) & 1)) hazards.push({lane: lane === -1 ? 1 : -1, offset: 13, kind: 'block'});
    const safe = index === 0 ? 0 : lane === 0 && hazards.length === 2 ? 1 : lane === 0 ? -1 : 0;
    for (let i = 0; i < 5; i++) pickups.push({lane: safe, offset: 6 + i * 3.2, height: 0.58});
    if (index > 0 && obstacle !== 'block') {
      if (obstacle === 'rope') {
        for (let i = 0; i < 5; i++) pickups.push({lane, offset: 14 + i * 1.9, height: i < 4 ? 2.05 : 1.15});
      } else {
        pickups.push({lane, offset: 11.2, height: 0.58},
          {lane, offset: 13, height: obstacle === 'beam' || obstacle === 'vines' || obstacle === 'gate' ? .35 : 1.35},
          {lane, offset: 15.6, height: 0.58});
      }
    }
  }
  return {index, zone, fork, hazards, pickups};
}

export function createRun(start: RunStart): Run {
  'worklet';
  return {distance: start.distance, coins: start.coins, lane: 0, x: 0, jump: 0, slide: 0, height: 0,
    time: 0, pickupMask: 0, segment: segmentAt(start.seed, Math.floor(start.distance / SEGMENT_LENGTH), start.mode === 'tutorial'),
    collision: null, completed: false, bufferedMove: null, bufferSeconds: 0, swing: 0};
}

export function applyMove(run: Run, move: Move) {
  'worklet';
  if (run.swing > 0) return;
  const local = run.distance % SEGMENT_LENGTH;
  const crossingFork = run.segment.fork && local >= 7.6 && local < 19;
  if (move === 'left' && !crossingFork) run.lane = Math.max(-1, run.lane - 1);
  if (move === 'right' && !crossingFork) run.lane = Math.min(1, run.lane + 1);
  if (move === 'jump' || move === 'slide') {
    if (run.slide === 0 && run.jump === 0) {
      if (move === 'jump') run.jump = JUMP_SECONDS;
      else run.slide = SLIDE_SECONDS;
    } else {
      run.bufferedMove = move;
      run.bufferSeconds = .18;
    }
  }
}

export function stepRun(run: Run, start: RunStart, dt: number) {
  'worklet';
  if (run.collision || run.completed) return;
  const from = run.distance;
  const speed = start.mode === 'tutorial' ? 6.1 : Math.min(17.2, 7.6 + run.distance * 0.011);
  run.distance += speed * dt;
  run.time += dt;
  if (run.distance >= TUTORIAL_DISTANCE && start.mode === 'tutorial') {
    run.completed = true;
    return;
  }
  run.x += (run.lane * LANE_WIDTH - run.x) * Math.min(1, dt * 15);
  run.jump = Math.max(0, run.jump - dt);
  run.slide = Math.max(0, run.slide - dt);
  run.swing = Math.max(0, run.swing - speed * dt);
  run.bufferSeconds = Math.max(0, run.bufferSeconds - dt);
  if (run.bufferSeconds === 0) run.bufferedMove = null;
  if (run.bufferedMove && run.jump === 0 && run.slide === 0) {
    applyMove(run, run.bufferedMove);
    run.bufferedMove = null;
    run.bufferSeconds = 0;
  }
  const swingProgress = run.swing / SWING_DISTANCE;
  run.height = run.swing > 0 ? .8 * swingProgress + 1.15 * Math.sin(Math.PI * swingProgress) :
    run.jump > 0 ? 1.43 * Math.sin(Math.PI * run.jump / JUMP_SECONDS) : 0;
  const index = Math.floor(run.distance / SEGMENT_LENGTH);
  if (index !== run.segment.index) {
    run.segment = segmentAt(start.seed, index, start.mode === 'tutorial');
    run.pickupMask = 0;
  }
  const base = index * SEGMENT_LENGTH;
  for (const hazard of run.segment.hazards) {
    const at = base + hazard.offset;
    if (from > at || run.distance < at || Math.abs(run.x - hazard.lane * LANE_WIDTH) > .84) continue;
    let safe = run.swing > 0;
    switch (hazard.kind) {
      case 'beam':
      case 'vines': safe ||= run.slide > 0; break;
      case 'gate': safe ||= gateRise(run.time, index) > (run.slide > 0 ? .34 : 1.08) + run.height; break;
      case 'root':
      case 'rubble': safe ||= run.height > .46; break;
      case 'fire':
      case 'gap': safe ||= run.height > .65; break;
      case 'rope':
        if (run.jump > 0 && run.height > .55) {
          run.swing = SWING_DISTANCE;
          run.lane = hazard.lane;
          run.x = hazard.lane * LANE_WIDTH;
          run.jump = 0;
          run.height = .8;
          run.bufferedMove = null;
          safe = true;
        }
        break;
    }
    if (!safe && (start.continues === 0 || run.time > .65)) {
      run.collision = hazard.kind;
      return;
    }
  }
  for (let i = 0; i < run.segment.pickups.length; i++) {
    const item = run.segment.pickups[i];
    if ((run.pickupMask & (1 << i)) !== 0 || Math.abs(run.distance - base - item.offset) > 0.68 ||
      Math.abs(run.x - item.lane * LANE_WIDTH) > 0.68 || Math.abs(run.height + (run.slide > 0 ? 0.35 : 0.58) - item.height) > 0.65) continue;
    run.pickupMask |= 1 << i;
    run.coins++;
  }
}

export function safeResumeDistance(distance: number) {
  return (Math.floor(distance / SEGMENT_LENGTH) + 1) * SEGMENT_LENGTH + 0.35;
}

export function dateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function dailySeed(day: string) {
  return (Number(day.replace(/-/g, '')) ^ 0x260705) >>> 0;
}
