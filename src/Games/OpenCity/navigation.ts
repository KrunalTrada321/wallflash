import city from './waterfront.json';
import stunts from './stunts.json';
import highlands from './highlands.json';
import expansion from './expansion.json';
import {freeSpace, type HarborStage} from './simulation';

export type WorldPoint = {x: number; z: number};
export type Waypoint = WorldPoint & {id: string; name: string; icon: string};

const {harbor, streetsX, streetsZ} = city;
export const LANDMARKS: readonly Waypoint[] = [
  {...harbor.entrance, id: 'galleria', name: 'Harbor Galleria', icon: 'storefront-outline'},
  {...harbor.dispatch, id: 'dispatch', name: 'Marina Dispatch', icon: 'cube-outline'},
  {x: 76, z: 55, id: 'promenade', name: 'Harbor Promenade', icon: 'water-outline'},
  {x: 28, z: 24, id: 'park', name: 'Harbor Park', icon: 'leaf-outline'},
  {x: 49, z: 412, id: 'south-beach', name: 'South Beach', icon: 'sunny-outline'},
  ...stunts.map(stunt => ({
    id: stunt.id, name: stunt.name, x: stunt.x, z: stunt.z, icon: 'trending-up-outline',
  })),
  ...highlands.waypoints,
  ...expansion.waypoints,
];

export function harborWaypoint(stage: HarborStage, walking: boolean, inside: boolean): Waypoint | null {
  if (stage === 'pickup') return LANDMARKS[1];
  if (stage === 'drive') return {...harbor.bay, id: 'parking', name: 'Galleria parking', icon: 'car-outline'};
  if (stage === 'handoff') {
    if (!walking) return {...harbor.bay, id: 'parking', name: 'Galleria parking', icon: 'car-outline'};
    return inside ? {...harbor.counter, id: 'counter', name: 'Information desk', icon: 'information-circle-outline'} : LANDMARKS[0];
  }
  return null;
}

type Edge = {a: number; b: number; length: number};
type Graph = {nodes: WorldPoint[]; edges: Edge[]; adjacent: {to: number; distance: number}[][]};
type RoadSnap = {edge: Edge; point: WorldPoint; fromA: number; gapSquared: number};

const distance = (a: WorldPoint, b: WorldPoint) => Math.hypot(a.x - b.x, a.z - b.z);

function clearSegment(a: WorldPoint, b: WorldPoint, radius: number) {
  const steps = Math.max(1, Math.ceil(distance(a, b) / (radius <= 0.3 ? 0.5 : 1.1)));
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    if (!freeSpace(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, radius)) return false;
  }
  return true;
}

let streetGraph: Graph | undefined;

function graph(): Graph {
  if (streetGraph) return streetGraph;
  const nodes = streetsZ.flatMap(z => streetsX.map(x => ({x, z})));
  const edges: Edge[] = [];
  const adjacent: Graph['adjacent'] = nodes.map(() => []);
  function connect(a: number, b: number) {
    if (!clearSegment(nodes[a], nodes[b], 1.2)) return;
    const length = distance(nodes[a], nodes[b]);
    edges.push({a, b, length});
    adjacent[a].push({to: b, distance: length});
    adjacent[b].push({to: a, distance: length});
  }
  for (let a = 0; a < nodes.length; a += 1) {
    const neighbours = [];
    if (a % streetsX.length < streetsX.length - 1) neighbours.push(a + 1);
    if (a + streetsX.length < nodes.length) neighbours.push(a + streetsX.length);
    for (const b of neighbours) connect(a, b);
  }
  for (const route of [city.coast.road, ...highlands.roads.map(road => road.points), ...expansion.roads.map(road => road.points)]) {
    let last = -1;
    for (const point of route) {
      let next = nodes.findIndex(node => distance(node, point) === 0);
      if (next < 0) {
        next = nodes.length;
        nodes.push(point);
        adjacent.push([]);
      }
      if (last >= 0 && next !== last) connect(last, next);
      last = next;
    }
  }
  streetGraph = {nodes, edges, adjacent};
  return streetGraph;
}

function nearestStreet(location: WorldPoint, street: Graph, radius: number): RoadSnap | undefined {
  const projections: RoadSnap[] = [];
  for (const edge of street.edges) {
    const a = street.nodes[edge.a];
    const b = street.nodes[edge.b];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((location.x - a.x) * dx + (location.z - a.z) * dz) / (edge.length * edge.length)));
    const x = a.x + dx * t;
    const z = a.z + dz * t;
    const gapSquared = (location.x - x) ** 2 + (location.z - z) ** 2;
    if (gapSquared < 68 ** 2) projections.push({edge, point: {x, z}, fromA: edge.length * t, gapSquared});
  }
  projections.sort((a, b) => a.gapSquared - b.gapSquared);
  return projections.find(candidate => clearSegment(location, candidate.point, radius));
}

let destinationSnap: {x: number; z: number; radius: number; snap: RoadSnap | undefined} | undefined;

export function findStreetRoute(origin: WorldPoint, destination: Waypoint, walking: boolean, inside: boolean): WorldPoint[] {
  const radius = walking ? 0.24 : 1.2;
  const target = !walking && destination.id === 'galleria' ? harbor.bay : destination;
  if (inside && (destination.id === 'counter' || harbor.activities.some(venue => venue.id === destination.id))) {
    const ramp = harbor.ramp;
    if (origin.z >= ramp.south || origin.x <= ramp.east && origin.z > ramp.north) {
      const rampX = (ramp.west + ramp.east) / 2;
      const descent = origin.z >= ramp.south ? [{x: rampX, z: origin.z}] : [];
      return [origin, ...descent, {x: rampX, z: ramp.north - 0.8}, {x: target.x, z: ramp.north - 0.8}, target];
    }
    if (clearSegment(origin, target, radius)) return [origin, target];
    const corridor = {x: target.x, z: origin.z > -36 ? -34.3 : -43.8};
    const approach = {x: origin.x, z: corridor.z};
    return clearSegment(origin, approach, radius) && clearSegment(approach, corridor, radius)
      ? [origin, approach, corridor, target] : [];
  }
  if (walking && distance(origin, target) < 42 && clearSegment(origin, target, radius)) return [origin, target];
  if (inside) return [origin, {x: harbor.entrance.x, z: harbor.entrance.z}];
  const street = graph();
  const start = nearestStreet(origin, street, radius);
  if (destinationSnap?.x !== target.x || destinationSnap.z !== target.z || destinationSnap.radius !== radius) {
    destinationSnap = {x: target.x, z: target.z, radius, snap: nearestStreet(target, street, radius)};
  }
  const end = destinationSnap.snap;
  if (!start || !end) return [];
  if (start.edge === end.edge) return [origin, start.point, end.point, target];

  const costs = street.nodes.map(() => Infinity);
  const parent = street.nodes.map(() => -1);
  const visited = street.nodes.map(() => false);
  costs[start.edge.a] = start.fromA;
  costs[start.edge.b] = start.edge.length - start.fromA;
  let bestArrival = Infinity;
  for (let step = 0; step < street.nodes.length; step += 1) {
    let next = -1;
    for (let index = 0; index < costs.length; index += 1) {
      if (!visited[index] && Number.isFinite(costs[index]) && (next === -1 || costs[index] < costs[next])) next = index;
    }
    if (next === -1 || costs[next] > bestArrival) break;
    if (next === end.edge.a) bestArrival = Math.min(bestArrival, costs[next] + end.fromA);
    if (next === end.edge.b) bestArrival = Math.min(bestArrival, costs[next] + end.edge.length - end.fromA);
    visited[next] = true;
    for (const neighbour of street.adjacent[next]) {
      const cost = costs[next] + neighbour.distance;
      if (cost < costs[neighbour.to]) {
        costs[neighbour.to] = cost;
        parent[neighbour.to] = next;
      }
    }
  }
  const costA = costs[end.edge.a] + end.fromA;
  const costB = costs[end.edge.b] + end.edge.length - end.fromA;
  if (!Number.isFinite(Math.min(costA, costB))) return [];
  const stops = [];
  for (let index = costA <= costB ? end.edge.a : end.edge.b; index !== -1; index = parent[index]) {
    stops.push(street.nodes[index]);
  }
  return [origin, start.point, ...stops.reverse(), end.point, target];
}
