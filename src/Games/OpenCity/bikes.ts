/** Sport bikes use ready-made CC0 GLBs; speeds are metres/second. */
export type BikeId = keyof typeof BIKES;
export const BIKES = {
  superbike: {name: 'Vortex Superbike', speed: 64, acceleration: 28, boost: 22, handling: 1.28, weight: 195, color: '#ff536d', price: 900, length: 2.15},
  apexBike: {name: 'Apex RR', speed: 71, acceleration: 31, boost: 25, handling: 1.34, weight: 198, color: '#51a8ff', price: 1250, length: 2.19},
  cometBike: {name: 'Comet R', speed: 67, acceleration: 29, boost: 23, handling: 1.53, weight: 183, color: '#e43e47', price: 1080, length: 2.06},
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
  const band = Math.min(5.999, Math.abs(speed) / BIKES[id].speed * 6);
  const gear = speed < -0.1 ? 'R' : Math.abs(speed) < 0.2 ? 'N' : String(Math.floor(band) + 1);
  return {gear, rpm: Math.abs(speed) < 0.2 ? 0.12 : 0.3 + (band % 1) * 0.65,
    lean: steering * Math.min(0.62, Math.abs(speed) * 0.025)};
}
