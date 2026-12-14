import city from './waterfront.json';

export const PEDESTRIAN_COUNT = city.districts.length;

export type PedestrianPose = {x: number; z: number; yaw: number; running: boolean};

export function pedestrianPose(index: number, time: number): PedestrianPose {
  'worklet';
  const district = city.districts[index];
  const lane = index % 2;
  const running = index % 4 === 3;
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
