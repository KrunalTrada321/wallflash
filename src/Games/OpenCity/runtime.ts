// Keep frame recovery and crowd selection allocation-free on the render worklet.
export const MAX_FRAME_DELTA = 4 / 60;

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
) {
  'worklet';
  let male = 0;
  let female = 0;
  const rangeSquared = range * range;
  for (let index = 0; index < people.length; index += 1) {
    const dx = people[index].x - x;
    const dz = people[index].z - z;
    const distance = dx * dx + dz * dz;
    if (distance >= rangeSquared) {
      continue;
    }
    const score = distance - (visible[index] ? 32 : 0);
    const side = index % 2;
    const count = side === 0 ? male : female;
    let position = Math.min(count, perModel - 1);
    if (count === perModel && score >= distances[position * 2 + side]) {
      continue;
    }
    while (position > 0 && score < distances[(position - 1) * 2 + side]) {
      candidates[position * 2 + side] = candidates[(position - 1) * 2 + side];
      distances[position * 2 + side] = distances[(position - 1) * 2 + side];
      position -= 1;
    }
    candidates[position * 2 + side] = index;
    distances[position * 2 + side] = score;
    if (side === 0) {
      male = Math.min(perModel, count + 1);
    } else {
      female = Math.min(perModel, count + 1);
    }
  }
  // Worklets Core shares arrays by index. Its array proxy omits methods such as fill and includes.
  for (let index = 0; index < visible.length; index += 1) {
    visible[index] = false;
  }
  for (let side = 0; side < 2; side += 1) {
    const count = side === 0 ? male : female;
    for (let rank = 0; rank < count; rank += 1) {
      visible[candidates[rank * 2 + side]] = true;
    }
  }
  // Retain each selected person's model to avoid animation/identity popping.
  for (let slot = 0; slot < slots.length; slot += 1) {
    if (slots[slot] >= 0 && !visible[slots[slot]]) {
      slots[slot] = -2;
    }
  }
  for (let side = 0; side < 2; side += 1) {
    const count = side === 0 ? male : female;
    for (let rank = 0; rank < count; rank += 1) {
      const index = candidates[rank * 2 + side];
      let existingSlot = side;
      while (existingSlot < slots.length && slots[existingSlot] !== index) {
        existingSlot += 2;
      }
      if (existingSlot < slots.length) {
        continue;
      }
      for (let slot = side; slot < slots.length; slot += 2) {
        if (slots[slot] >= 0) {
          continue;
        }
        slots[slot] = index;
        break;
      }
    }
  }
}
