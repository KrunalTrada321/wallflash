import city from './waterfront.json';
import ownedCars from './ownedCars.json';
import highlands from './highlands.json';
import expansion from './expansion.json';
import {BIKES, isBike, type BikeId} from './bikes';
import {isPlane, PLANE_SPECS, type PlaneId} from './airportDistrict';

export type Point = {x: number; z: number};
export type Parking = Point & {yaw: number};
export type VehicleMode = 'road' | 'boat' | 'air';
export type VehicleId = BikeId | PlaneId | 'ferrari' | 'touring' | 'pickup' | 'apex' | 'boat' | 'helicopter';
export type CatalogVehicleId = Exclude<VehicleId, PlaneId>;
export type MissionId = 'handoff' | 'checkpoint' | 'ferry' | 'market' | 'switchback' | 'service' |
  'glass' | 'rough-water' | 'festival' | 'rooftop' | 'lighthouse' | 'coastal-circuit' | 'highland-run';

export const WATER_DOCKS = [{x: 88, z: 56, yaw: 0}, {x: 112, z: -142, yaw: 0}];
export const AIR_PADS = [{x: 77, z: 104, yaw: 0}, {x: -307, z: -99, yaw: Math.PI / 2}, {x: 129, z: -145, yaw: 0}];
export const PUBLIC_HELIPAD = {...city.publicHelipad, id: 'training-helipad', name: 'South Wharf Flight Pad', icon: 'airplane-outline'};
export const LANDING_PADS = [...AIR_PADS, PUBLIC_HELIPAD];
export const ISLAND = {west: 113, east: 146, north: -163, south: -129};
export const DEPOT = {x: -72, z: 63};

export const VEHICLES: Record<VehicleId, {name: string; mode: VehicleMode; price: number; speed: number; unlock?: MissionId}> = {
  ferrari: {name: 'Ferrari', mode: 'road', price: 0, speed: 42},
  superbike: {...BIKES.superbike, mode: 'road'},
  apexBike: {...BIKES.apexBike, mode: 'road'},
  cometBike: {...BIKES.cometBike, mode: 'road'},
  touring: {name: ownedCars.touring.name, mode: 'road', price: 700, speed: 36, unlock: 'ferry'},
  pickup: {name: ownedCars.pickup.name, mode: 'road', price: 1000, speed: 29, unlock: 'service'},
  apex: {name: ownedCars.apex.name, mode: 'road', price: 1850, speed: 48, unlock: 'switchback'},
  boat: {name: 'Harbor Speedboat', mode: 'boat', price: 1500, speed: 24, unlock: 'rough-water'},
  helicopter: {name: 'Harbor Helicopter', mode: 'air', price: 3200, speed: 31, unlock: 'rooftop'},
  taildragger: {name: 'Taildragger', mode: 'air', price: 0, speed: 53},
  passengerJet: {name: 'Passenger Jet', mode: 'air', price: 0, speed: 78},
  privateJet: {name: 'Private Jet', mode: 'air', price: 0, speed: 65},
};
export function vehicleLength(id: VehicleId) {
  'worklet';
  if (id === 'touring' || id === 'pickup' || id === 'apex') return ownedCars[id].length;
  if (isBike(id)) return BIKES[id].length;
  if (isPlane(id)) return PLANE_SPECS[id].length;
  return 4.56;
}

export const VEHICLE_IDS = (Object.keys(VEHICLES) as VehicleId[]).filter((id): id is CatalogVehicleId => !isPlane(id));

export type Objective = Point & {label: string; mode: 'foot' | VehicleMode; kind: 'interact' | 'gate' | 'stop'};
export type Mission = {
  name: string; icon: string; district: string; start: Point; reward: number; seconds: number;
  after?: MissionId; loaner?: VehicleId; launch?: Parking; objectives: readonly Objective[];
};
const foot = (x: number, z: number, label: string): Objective => ({x, z, label, mode: 'foot', kind: 'interact'});
const road = (x: number, z: number, label: string, kind: Objective['kind'] = 'gate'): Objective =>
  ({x, z, label, mode: 'road', kind});

export const CAMPAIGN: Record<MissionId, Mission> = {
  handoff: {name: 'Harbor Handoff', icon: 'cube-outline', district: 'Marina Row', start: city.harbor.dispatch,
    reward: 180, seconds: 0, objectives: []},
  checkpoint: {name: 'Checkpoint Run', icon: 'flag-outline', district: 'Marina Row', start: {x: -39, z: 58},
    reward: 120, seconds: 90, loaner: 'ferrari', launch: {x: -38, z: 55, yaw: Math.PI / 2},
    objectives: city.checkpoints.map(({x, z}, n) => road(x, z, `Checkpoint ${n + 1}`))},
  ferry: {name: 'Last Ferry', icon: 'time-outline', district: 'Harbor Promenade', start: {x: 76, z: 53},
    after: 'handoff', reward: 160, seconds: 100,
    objectives: [foot(75, 40, 'Pick up the ferry manifest'), foot(78, 84, 'Deliver to the pier attendant')]},
  market: {name: 'Market Pickup', icon: 'basket-outline', district: 'West Market', start: {x: -119, z: -52},
    after: 'handoff', reward: 210, seconds: 0, objectives: [
      foot(-109, -46, 'Collect the produce'), foot(-92, -7.5, 'Collect the drinks'),
      foot(-105, 6, 'Drop off the produce'), foot(-76, 6, 'Drop off the drinks')]},
  switchback: {name: 'Switchback Cup', icon: 'trophy-outline', district: 'Hillview', start: {x: -318, z: -167},
    after: 'checkpoint', reward: 260, seconds: 110, loaner: 'touring', launch: {x: -316, z: -165, yaw: Math.PI / 2},
    objectives: [road(-258, -165, 'Reach the hill junction'), road(-256, -110, 'Turn across Hillview'),
      road(-321, -110, 'Cross the west junction'), road(-320, -163, 'Finish the loop')]},
  service: {name: 'Breakwater Service', icon: 'construct-outline', district: 'West Depot', start: DEPOT,
    after: 'ferry', reward: 320, seconds: 0, loaner: 'pickup', launch: {x: -67, z: 55, yaw: 0},
    objectives: [road(-64, 109, 'Stop to load the supplies', 'stop'), road(0, 110, 'Take the south road'),
      road(64, 109, 'Park at Breakwater', 'stop')]},
  glass: {name: 'Glass Quarter Sprint', icon: 'speedometer-outline', district: 'Glass Quarter',
    start: {x: 56.5, z: -49.5}, after: 'switchback', reward: 350, seconds: 75, loaner: 'apex',
    launch: {x: 62, z: -50, yaw: 0}, objectives: [road(64, 0, 'Glass Quarter crossing'),
      road(64, 55, 'Harbor junction'), road(0, 55, 'Marina finish')]},
  'rough-water': {name: 'Rough Water', icon: 'water-outline', district: 'Ferry docks', start: {x: 81, z: 55},
    after: 'service', reward: 440, seconds: 100, loaner: 'boat', launch: WATER_DOCKS[0],
    objectives: [{x: 106, z: -43, label: 'Pass the channel marker', mode: 'boat', kind: 'gate'},
      {...WATER_DOCKS[1], label: 'Stop at the island dock', mode: 'boat', kind: 'stop'}]},
  festival: {name: 'Festival Line', icon: 'musical-notes-outline', district: 'Marina Row', start: {x: -48, z: 66},
    after: 'market', reward: 590, seconds: 85, loaner: 'superbike', launch: {x: -48, z: 57, yaw: Math.PI / 2},
    objectives: [road(-6, 55, 'Collect the lights', 'stop'), road(63, 55, 'Deliver to the promenade', 'stop'),
      road(64, 110, 'Stop at the wharf stage', 'stop')]},
  rooftop: {name: 'Rooftop Relief', icon: 'airplane-outline', district: 'Harbor helipad', start: {x: 77, z: 98},
    after: 'rough-water', reward: 650, seconds: 135, loaner: 'helicopter', launch: AIR_PADS[0],
    objectives: [{x: -48, z: -20, label: 'Fly through the harbor corridor', mode: 'air', kind: 'gate'},
      {...AIR_PADS[1], label: 'Land at the Hillview pad', mode: 'air', kind: 'stop'}]},
  lighthouse: {name: 'Lighthouse After the Storm', icon: 'flashlight-outline', district: 'Harbor helipad',
    start: {x: 77, z: 111}, after: 'rooftop', reward: 700, seconds: 135, loaner: 'helicopter', launch: AIR_PADS[0],
    objectives: [{...AIR_PADS[2], label: 'Land on the island to unload', mode: 'air', kind: 'stop'},
      {...AIR_PADS[0], label: 'Return to the harbor pad', mode: 'air', kind: 'stop'}]},
  'coastal-circuit': {name: 'South Coast Circuit', icon: 'flag-outline', district: 'South Beach',
    start: {x: 71, z: 239}, launch: {x: 65, z: 239, yaw: 0}, loaner: 'apexBike', reward: 275, seconds: 105,
    objectives: city.coast.raceGates.map((index, gate) => {
      const {x, z} = city.coast.road[index];
      return road(x, z, gate === city.coast.raceGates.length - 1 ? 'Finish the circuit' : `Coastal gate ${gate + 1}`);
    })},
  'highland-run': {name: 'Highland Run', icon: 'flag-outline', district: 'Southern Highlands',
    start: {x: -379, z: 221}, launch: {x: -384, z: 222, yaw: 0},
    loaner: 'pickup', reward: 340, seconds: 155,
    objectives: highlands.roads[0].points.filter((_, index, points) =>
      index > 0 && (index % 10 === 0 && index < points.length - 5 || index === points.length - 1),
    ).map(({x, z}, index, gates) =>
      road(x, z, index === gates.length - 1 ? 'Finish at the coastal junction' : `Highland gate ${index + 1}`))},
};
export const MISSION_IDS = Object.keys(CAMPAIGN) as MissionId[];

export function missionUnlocked(id: MissionId, completed: readonly MissionId[]) {
  const after = CAMPAIGN[id].after;
  return !after || completed.includes(after);
}

export function isIsland(x: number, z: number) {
  'worklet';
  const island = expansion.island;
  const bridge = expansion.bridge;
  return x >= ISLAND.west && x <= ISLAND.east && z >= ISLAND.north && z <= ISLAND.south ||
    x >= island.west && x <= island.east && z >= island.north && z <= island.south ||
    x >= bridge.west && x <= bridge.east && z >= bridge.north && z <= bridge.south;
}
