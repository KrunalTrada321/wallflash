/** Phase 1 bikes use labeled primitive placeholder GLBs; speeds are metres/second. */
export type BikeId = 'superbike' | 'naked' | 'scooter' | 'cruiser';
export const BIKES = {
  superbike: {name: 'Vortex Superbike', speed: 52, acceleration: 23, handling: 1.28, weight: 195, color: '#ff536d', price: 900, length: 2.15},
  naked: {name: 'Street Naked', speed: 40, acceleration: 21, handling: 1.48, weight: 180, color: '#51e7c5', price: 650, length: 2.05},
  scooter: {name: 'Marina Scooter', speed: 22, acceleration: 15, handling: 1.65, weight: 115, color: '#ffc46b', price: 450, length: 1.95},
  cruiser: {name: 'Coastal Cruiser', speed: 35, acceleration: 17, handling: 1.12, weight: 285, color: '#9389ff', price: 750, length: 2.45},
};
export const BIKE_IDS = Object.keys(BIKES) as BikeId[];
export function isBike(id: string): id is BikeId {
  'worklet';
  return id === 'superbike' || id === 'naked' || id === 'scooter' || id === 'cruiser';
}
export function bikeTelemetry(id: BikeId, speed: number, steering: number) {
  'worklet';
  const ratio = Math.min(1, Math.abs(speed) / BIKES[id].speed);
  const gear = speed < -0.1 ? 'R' : Math.abs(speed) < 0.2 ? 'N' : String(Math.min(6, Math.floor(ratio * 5) + 1));
  return {gear, rpm: Math.abs(speed) < 0.2 ? 0.12 : 0.3 + (ratio * 5 % 1) * 0.65,
    lean: -steering * Math.min(0.62, Math.abs(speed) * 0.025)};
}
