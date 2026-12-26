import city from './waterfront.json';

const LANDMARK_PEDESTRIANS = 4;
const districts = [...city.districts,
  {name: 'Skyline Plaza', minX: -598, maxX: -581, minZ: 31, maxZ: 82},
  {name: 'Skyline Mall', minX: -677, maxX: -608, minZ: 22, maxZ: 88},
  {name: 'Airport Terminal', minX: -747, maxX: -729, minZ: -4, maxZ: 49},
  {name: 'Cedar Loop', minX: -544, maxX: -513, minZ: -39, maxZ: -12},
  {name: 'Eastbreak Island', minX: 280, maxX: 319, minZ: 135, maxZ: 171}];
const districtPopulation: Record<string, number> = {
  'Marina Row': 3,
  'Harbor Park': 6,
  'North Point': 4,
  'West Commons': 4,
  'West Market': 7,
  'Skyline Mall': 8,
  'Skyline Plaza': 6,
  'Foundry Row': 3,
  'Cypress Row': 3,
  Breakwater: 3,
  Railyard: 2,
  'West Depot': 4,
  'North Harbor': 4,
  Hillview: 4,
};
const districtRoutes = Array.from({length: 8}, (_, lane) => districts.flatMap(district => {
  const count = districtPopulation[district.name] ?? 3;
  return lane < count ? [{district, lane, count}] : [];
})).flat();
const DISTRICT_PEDESTRIANS = districtRoutes.length;
const TALK_SPOTS = [
  {x: -224, z: -82, count: 3}, {x: -302, z: 65, count: 3}, {x: 77, z: 48, count: 3},
  {x: 33, z: 34, count: 3}, {x: -157, z: 33, count: 3}, {x: -108, z: -5, count: 3},
  {x: 35, z: -43, count: 3}, {x: -306, z: -113, count: 3}, {x: 26, z: 84, count: 3},
  {x: -233, z: -67, count: 2}, {x: -14, z: -67, count: 2}, {x: 34, z: -207, count: 3}, {x: -95, z: 185, count: 3},
  {x: -589, z: 57, count: 4}, {x: -629, z: 48, count: 4}, {x: -739, z: 11, count: 3},
];
const CHAT_START = DISTRICT_PEDESTRIANS + LANDMARK_PEDESTRIANS;
const talkMembers = TALK_SPOTS.flatMap((spot, group) =>
  Array.from({length: spot.count}, (_, member) => {
    const angle = group * 0.73 + member * Math.PI * 2 / spot.count;
    return {x: spot.x + Math.sin(angle) * 1.08, z: spot.z + Math.cos(angle) * 1.08,
      yaw: angle + Math.PI, group, member, count: spot.count};
  }));
const CHILDREN = [{x: 45.1, z: -44.93}, {x: 47.5, z: -44.95}, {x: 49.6, z: -44.92}];
const CHILD_START = CHAT_START + talkMembers.length;
const PLAY_START = CHILD_START + CHILDREN.length;
const pedestrianRoutesJson = JSON.stringify({districtRoutes, talkMembers});
export const CROSSING_PEDESTRIAN = DISTRICT_PEDESTRIANS + 2;
export const PEDESTRIAN_COUNT = PLAY_START + 8;

export type PedestrianPose = {x: number; z: number; yaw: number; running: boolean; group?: number; speaker?: boolean; child?: boolean};

export function pedestrianPose(index: number, time: number): PedestrianPose {
  'worklet';
  if (index >= PLAY_START) {
    const number = index - PLAY_START;
    const local = number % 4;
    const angle = time * (0.78 + local * 0.08) + local * Math.PI / 2;
    const radius = 2.1 + local * 0.45;
    const location = number < 4 ? {x: 28, z: 38} : {x: -624, z: 54};
    return {x: location.x + Math.sin(angle) * radius, z: location.z + Math.cos(angle) * radius,
      yaw: angle + Math.PI / 2, running: true, child: true};
  }
  if (index >= CHILD_START) {
    const cabinet = CHILDREN[index - CHILD_START];
    return {x: cabinet.x, z: cabinet.z, yaw: Math.PI, running: false, child: true, speaker: true};
  }
  const runtime = globalThis as typeof globalThis & {
    openCityPedestrianRoutes?: {districtRoutes: typeof districtRoutes; talkMembers: typeof talkMembers};
  };
  const data = runtime.openCityPedestrianRoutes ??= JSON.parse(pedestrianRoutesJson);
  if (index >= CHAT_START) {
    const {x, z, yaw, group, member, count} = data.talkMembers[index - CHAT_START];
    return {x, z, yaw, group, running: false, speaker: Math.floor(time / 3.3 + group) % count === member};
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
  const {district, lane, count} = data.districtRoutes[index];
  const running = lane === 1 && (district.name === 'Harbor Park' || district.name === 'South Gardens' ||
    district.name === 'Skyline Plaza') || lane === 4 && index % 3 === 1;
  const inset = 1.2 + lane * 0.55;
  const west = district.minX + inset;
  const east = district.maxX - inset;
  const north = district.minZ + inset;
  const south = district.maxZ - inset;
  const width = east - west;
  const depth = south - north;
  const perimeter = 2 * (width + depth);
  const start = index === 1 ? 10.5 : perimeter * lane / count + 6 * index;
  const speed = running ? 3.4 : 1.25 + (lane % 3) * 0.2;
  let distance = (time * speed + start) % perimeter;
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
