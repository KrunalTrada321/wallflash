/** Phase 1 bikes use labeled primitive placeholder GLBs; speeds are metres/second. */
export type BikeId = keyof typeof BIKES;
export const BIKES = {
  superbike: {name: 'Vortex Superbike', speed: 52, acceleration: 23, handling: 1.28, weight: 195, color: '#ff536d', price: 900, length: 2.15},
  naked: {name: 'Street Naked', speed: 40, acceleration: 21, handling: 1.48, weight: 180, color: '#51e7c5', price: 650, length: 2.05},
  scooter: {name: 'Marina Scooter', speed: 22, acceleration: 15, handling: 1.65, weight: 115, color: '#ffc46b', price: 450, length: 1.95},
  cruiser: {name: 'Coastal Cruiser', speed: 35, acceleration: 17, handling: 1.12, weight: 285, color: '#9389ff', price: 750, length: 2.45},
  apexBike: {name: 'Apex RR', speed: 58, acceleration: 24.5, handling: 1.34, weight: 198, color: '#51a8ff', price: 1250, length: 2.19},
  cometBike: {name: 'Comet R', speed: 55, acceleration: 22, handling: 1.53, weight: 183, color: '#efbc49', price: 1080, length: 2.06},
};
export const BIKE_IDS = Object.keys(BIKES) as BikeId[];
export function isBike(id: string): id is BikeId {
  'worklet';
  // Filament exposes captured objects through JSI, where own-property checks can match missing keys.
  for (let index = 0; index < BIKE_IDS.length; index += 1) {
    if (BIKE_IDS[index] === id) return true;
  }
  return false;
}
export function bikeTelemetry(id: BikeId, speed: number, steering: number) {
  'worklet';
  const ratio = Math.min(1, Math.abs(speed) / BIKES[id].speed);
  const gear = speed < -0.1 ? 'R' : Math.abs(speed) < 0.2 ? 'N' : String(Math.min(6, Math.floor(ratio * 5) + 1));
  return {gear, rpm: Math.abs(speed) < 0.2 ? 0.12 : 0.3 + (ratio * 5 % 1) * 0.65,
    lean: -steering * Math.min(0.62, Math.abs(speed) * 0.025)};
}
