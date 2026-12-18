import district from './westhaven.json';

export const {airport, mall: districtMall, planes: AIRPORT_PLANES, runways} = district;
export type PlaneId = 'passengerJet' | 'taildragger';

export function isPlane(vehicle: string): vehicle is PlaneId {
  'worklet';
  return vehicle === 'passengerJet' || vehicle === 'taildragger';
}

export function insideDistrictMall(x: number, z: number) {
  'worklet';
  return x > districtMall.west && x < districtMall.east && z > districtMall.north && z < districtMall.south;
}

export function districtMallWall(x: number, z: number, upper = false) {
  'worklet';
  const {west, east, north, south, doorNorth, doorSouth} = districtMall;
  if (x < west - 0.65 || x > east + 0.65 || z < north - 0.65 || z > south + 0.65) return false;
  return x < west + 0.65 || z < north + 0.65 || z > south - 0.65 ||
    x > east - 0.65 && (upper || z < doorNorth || z > doorSouth);
}

export function onAirportRunway(x: number, z: number) {
  'worklet';
  return runways.some(runway => Math.abs(x - runway.x) < runway.width / 2 &&
    z > runway.north && z < runway.south);
}
