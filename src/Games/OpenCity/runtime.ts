// Keep frame recovery and crowd selection allocation-free on the render worklet.
export const MAX_FRAME_DELTA = 4 / 60;

export const CITY_LIGHTS = [
  {sky: [0.39, 0.55, 0.68], intensity: 40_000, tint: [1, 0.76, 0.52]},
  {sky: [0.22, 0.47, 0.67], intensity: 58_000, tint: [1, 0.89, 0.78]},
  {sky: [0, 0, 0], intensity: 9_000, tint: [0.62, 0.76, 1]},
];

export function cityLightCycle(time: number) {
  'worklet';
  // Fade into the next lighting state during the last five seconds of each phase.
  const phase = Math.floor(time / 90) % CITY_LIGHTS.length;
  const t = Math.max(0, (time % 90 - 85) / 5);
  return {phase, nextPhase: (phase + 1) % CITY_LIGHTS.length, blend: t * t * (3 - 2 * t)};
}

export function animationInView(
  x: number,
  y: number,
  z: number,
  eye: readonly number[],
  target: readonly number[],
) {
  'worklet';
  const forwardX = target[0] - eye[0];
  const forwardY = target[1] - eye[1];
  const forwardZ = target[2] - eye[2];
  const dot = (x - eye[0]) * forwardX + (y - eye[1]) * forwardY + (z - eye[2]) * forwardZ;
  // Only skip actors entirely behind the camera, with a two-metre bounds margin.
  // This remains conservative when looking down from a rooftop or flying vehicle.
  return dot >= 0 || dot * dot <= 4 * (forwardX * forwardX + forwardY * forwardY + forwardZ * forwardZ);
}

export function frameDelta(seconds: number, reset = false) {
  'worklet';
  // Discard the first interval after resume; cap stalls without halting a slow device.
  if (reset || !Number.isFinite(seconds) || seconds <= 0) {
    return 0;
  }
  return Math.min(MAX_FRAME_DELTA, seconds);
}

export function defaultGraphics(
  lowRam: boolean,
  memoryBytes: number,
): 'balanced' | 'performance' {
  return lowRam || (memoryBytes > 0 && memoryBytes <= 3 * 1024 ** 3)
    ? 'performance'
    : 'balanced';
}

export function selectCrowd(
  people: readonly {x: number; z: number}[],
  x: number,
  z: number,
  range: number,
  perModel: number,
  visible: boolean[],
  slots: number[],
  candidates: number[],
  distances: number[],
  modelCount = 2,
  visibleLimit = perModel * modelCount,
  eye?: readonly number[],
  target?: readonly number[],
) {
  'worklet';
  // Keep nearest candidates for each design, then select the nearest visible crowd.
  const forwardX = eye && target ? target[0] - eye[0] : 0;
  const forwardZ = eye && target ? target[2] - eye[2] : 0;
  const horizontal = Math.hypot(forwardX, forwardZ);
  const rearMargin = 4 * horizontal;
  const groundView = eye && target && Math.abs(target[1] - eye[1]) < horizontal;
  for (let slot = 0; slot < slots.length; slot += 1) {
    candidates[slot] = -1;
    distances[slot] = Infinity;
  }
  const rangeSquared = range * range;
  for (let index = 0; index < people.length; index += 1) {
    const dx = people[index].x - x, dz = people[index].z - z;
    const distance = dx * dx + dz * dz;
    if (distance >= rangeSquared) continue;
    // Keep the immediate surroundings populated when the camera turns. Skip
    // distant characters fully behind the view using a conservative margin.
    if (groundView && eye && distance > 18 ** 2 &&
      (people[index].x - eye[0]) * forwardX + (people[index].z - eye[2]) * forwardZ < -rearMargin) continue;
    const score = distance - (visible[index] ? 32 : 0);
    const model = index % modelCount;
    let rank = perModel - 1;
    if (score >= distances[rank * modelCount + model]) continue;
    while (rank > 0 && score < distances[(rank - 1) * modelCount + model]) {
      candidates[rank * modelCount + model] = candidates[(rank - 1) * modelCount + model];
      distances[rank * modelCount + model] = distances[(rank - 1) * modelCount + model];
      rank -= 1;
    }
    candidates[rank * modelCount + model] = index;
    distances[rank * modelCount + model] = score;
  }
  for (let index = 0; index < visible.length; index += 1) visible[index] = false;
  for (let selected = 0; selected < visibleLimit; selected += 1) {
    let best = -1;
    for (let slot = 0; slot < slots.length; slot += 1) {
      if (candidates[slot] >= 0 && (best < 0 || distances[slot] < distances[best])) best = slot;
    }
    if (best < 0) break;
    visible[candidates[best]] = true;
    // Keep the rank in the buffer and mark this actor as selected.
    candidates[best] = -2 - candidates[best];
  }
  // Retain identity and animation state when nearby people remain selected.
  for (let slot = 0; slot < slots.length; slot += 1) {
    if (slots[slot] >= 0 && !visible[slots[slot]]) slots[slot] = -2;
  }
  for (let candidate = 0; candidate < candidates.length; candidate += 1) {
    if (candidates[candidate] >= -1) continue;
    const index = -2 - candidates[candidate];
    const model = candidate % modelCount;
    let found = false;
    for (let slot = model; slot < slots.length; slot += modelCount) {
      if (slots[slot] === index) {found = true; break;}
    }
    if (found) continue;
    for (let slot = model; slot < slots.length; slot += modelCount) {
      if (slots[slot] < 0) {slots[slot] = index; break;}
    }
  }
}
