import stunts from './stunts.json';

const stuntsJson = JSON.stringify(stunts);

export function stuntHeight(x: number, z: number) {
  'worklet';
  const runtime = globalThis as typeof globalThis & {openCityStunts?: typeof stunts};
  const localStunts = runtime.openCityStunts ??= JSON.parse(stuntsJson) as typeof stunts;
  let height = 0;
  for (const stunt of localStunts) {
    const dx = x - stunt.x, dz = z - stunt.z;
    // Broad phase avoids trigonometry across the rest of the city.
    if (Math.abs(dx) > stunt.length + stunt.width || Math.abs(dz) > stunt.length + stunt.width) continue;
    const sin = Math.sin(stunt.yaw), cos = Math.cos(stunt.yaw);
    const along = dx * sin + dz * cos;
    const side = dx * cos - dz * sin;
    if (along < 0 || along > stunt.length || Math.abs(side) > stunt.width / 2) continue;
    const t = along / stunt.length;
    // Bumps use the same segmented profile as the visible mesh.
    const segment = Math.min(15, Math.floor(t * 16));
    const fraction = t * 16 - segment;
    const shape = stunt.kind === 'ramp' ? 1 - Math.abs(2 * t - 1) :
      Math.sin(segment / 16 * Math.PI) * (1 - fraction) + Math.sin((segment + 1) / 16 * Math.PI) * fraction;
    height = Math.max(height, stunt.height * shape);
  }
  return height;
}
