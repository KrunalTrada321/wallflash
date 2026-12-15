import city from './waterfront.json';

const LANDMARK_PEDESTRIANS = 4;
const DISTRICT_PEDESTRIANS = city.districts.length * 3;
const TALK_SPOTS = [
  {x: -35, z: 61, count: 3}, {x: -51, z: 47, count: 3}, {x: 77, z: 48, count: 3},
  {x: 33, z: 34, count: 3}, {x: -157, z: 33, count: 3}, {x: -108, z: -5, count: 3},
  {x: 35, z: -43, count: 3}, {x: -306, z: -113, count: 3}, {x: 26, z: 84, count: 3},
];
const CHAT_START = DISTRICT_PEDESTRIANS + LANDMARK_PEDESTRIANS;
const CHILDREN = [{x: 45.1, z: -44.93}, {x: 47.5, z: -44.95}, {x: 49.6, z: -44.92}];
const CHILD_START = CHAT_START + TALK_SPOTS.reduce((count, spot) => count + spot.count, 0);
export const CROSSING_PEDESTRIAN = DISTRICT_PEDESTRIANS + 2;
export const PEDESTRIAN_COUNT = CHILD_START + CHILDREN.length;

export type PedestrianPose = {x: number; z: number; yaw: number; running: boolean; group?: number; speaker?: boolean; child?: boolean};

export function pedestrianPose(index: number, time: number): PedestrianPose {
  'worklet';
  if (index >= CHILD_START) {
    const cabinet = CHILDREN[index - CHILD_START];
    return {x: cabinet.x, z: cabinet.z, yaw: Math.PI, running: false, child: true, speaker: true};
  }
  if (index >= CHAT_START) {
    let member = index - CHAT_START;
    for (let group = 0; group < TALK_SPOTS.length; group += 1) {
      const spot = TALK_SPOTS[group];
      if (member < spot.count) {
        const angle = group * 0.73 + member * Math.PI * 2 / spot.count;
        return {x: spot.x + Math.sin(angle) * 1.08, z: spot.z + Math.cos(angle) * 1.08,
          yaw: angle + Math.PI, running: false, group, speaker: Math.floor(time / 3.3 + group) % spot.count === member};
      }
      member -= spot.count;
    }
  }
  const landmark = index - DISTRICT_PEDESTRIANS;
  if (landmark === 0) return {x: 31.5, z: -30.27, yaw: Math.PI, running: false};
  if (landmark === 1) return {x: 47.5, z: -38.5 + Math.sin(time * 0.25) * 5.2, yaw: 0, running: false};
  if (landmark === 2) {
    const phase = time % 22;
    const crossing = Math.max(0, Math.min(1, (phase - 3) / 7)) - Math.max(0, Math.min(1, (phase - 14) / 7));
    return {x: -31, z: 48.6 + crossing * 13.5, yaw: phase < 14 ? 0 : Math.PI, running: false};
  }
  if (landmark === 3) return {x: -42.56, z: 64.3, yaw: Math.PI, running: false};
  const district = city.districts[index % city.districts.length];
  const lane = Math.floor(index / city.districts.length);
  const running = lane === 1 && (district.name === 'Harbor Park' || district.name === 'South Gardens');
  const inset = 1.2 + lane * 0.55;
  const west = district.minX + inset;
  const east = district.maxX - inset;
  const north = district.minZ + inset;
  const south = district.maxZ - inset;
  const width = east - west;
  const depth = south - north;
  const perimeter = 2 * (width + depth);
  const start = index === 1 ? 10.5 : perimeter * (lane + 1) / 4 + 6 * index;
  let distance = (time * (running ? 3.4 : 1.5) + start) % perimeter;
  if (distance < width) {
    return {x: west + distance, z: south, yaw: Math.PI / 2, running};
  }
  distance -= width;
  if (distance < depth) {
    return {x: east, z: south - distance, yaw: Math.PI, running};
  }
  distance -= depth;
  if (distance < width) {
    return {x: east - distance, z: north, yaw: -Math.PI / 2, running};
  }
  return {x: west, z: north + distance - width, yaw: 0, running};
}
