import district from './westhaven.json';

export const {airport, mall: districtMall, runways} = district;
const {west, east, north, south, doorNorth, doorSouth} = districtMall;
export type PlaneId = 'passengerJet' | 'taildragger' | 'privateJet';

export function isPlane(vehicle: string): vehicle is PlaneId {
  'worklet';
  return vehicle === 'passengerJet' || vehicle === 'taildragger' || vehicle === 'privateJet';
}

export const AIRPORT_PLANES = district.planes.map(plane => {
  if (!isPlane(plane.vehicle)) throw new Error('Unknown airport aircraft ' + plane.vehicle);
  return {...plane, vehicle: plane.vehicle};
});
export const PLANE_SPECS = Object.fromEntries(AIRPORT_PLANES.map(plane => [plane.vehicle, plane])) as
  Record<PlaneId, typeof AIRPORT_PLANES[number]>;

export function insideDistrictMall(x: number, z: number) {
  'worklet';
  return x > west && x < east && z > north && z < south;
}

export function districtMallWall(x: number, z: number, upper = false) {
  'worklet';
  if (x < west - 0.65 || x > east + 0.65 || z < north - 0.65 || z > south + 0.65) return false;
  return x < west + 0.65 || z < north + 0.65 || z > south - 0.65 ||
    x > east - 0.65 && (upper || z < doorNorth || z > doorSouth);
}

export function onAirportRunway(x: number, z: number) {
  'worklet';
  return runways.some(runway => Math.abs(x - runway.x) < runway.width / 2 &&
    z > runway.north && z < runway.south);
}
