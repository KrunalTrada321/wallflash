import {createSpatialGrid, indexPositions, nearbyIndices} from '../../src/Games/OpenCity/spatialGrid';
import {CROSSING_PEDESTRIAN, pedestrianPose} from '../../src/Games/OpenCity/pedestrians';
import {freeSpace} from '../../src/Games/OpenCity/simulation';
import {createPeople, createTraffic, updatePerson, updateTraffic} from '../../src/Games/OpenCity/streetLife';
import city from '../../src/Games/OpenCity/waterfront.json';

test('moves the marina group into two walkable pockets and keeps the crossing', () => {
  const people = createPeople();
  const groups = people.filter(person => person.group !== undefined);
  for (const [x, z] of [[-233, -67], [-14, -67]]) {
    const visitors = groups.filter(person => Math.hypot(person.x - x, person.z - z) < 1.1);
    expect(visitors).toHaveLength(2);
    expect(visitors.every(person => freeSpace(person.x, person.z, 0.3))).toBe(true);
  }
  expect(groups.some(person => Math.hypot(person.x - city.spawn.x, person.z - city.spawn.z) < 15)).toBe(false);
  expect(pedestrianPose(CROSSING_PEDESTRIAN, 9).x).toBe(-31);
});

test('spatial queries reuse storage and include every nearby actor across negative coordinates and bucket collisions', () => {
  const grid = createSpatialGrid();
  const points = Array.from({length: 300}, (_, index) => ({
    x: (index * 263 % 1057) - 802,
    z: (index * 487 % 983) - 500,
  }));
  indexPositions(grid, points);
  const storage = nearbyIndices(grid, -16, 16, 14);
  for (const point of points) {
    const choices = nearbyIndices(grid, point.x, point.z, 14);
    expect(choices).toBe(storage);
    expect(new Set(choices).size).toBe(choices.length);
    const inRange = index => Math.abs(points[index].x - point.x) <= 14 && Math.abs(points[index].z - point.z) <= 14;
    expect(choices.filter(inRange).sort((a, b) => a - b))
      .toEqual(points.map((_, index) => index).filter(inRange));
  }
  indexPositions(grid, [{x: 190, z: 200}]);
  expect(nearbyIndices(grid, -16, 16, 14)).toEqual([]);
});

test('indexed traffic and pedestrian updates match full searches along a waterfront route', () => {
  const people = createPeople();
  const indexedPeople = createPeople();
  const traffic = createTraffic();
  const indexedTraffic = createTraffic();
  const peopleGrid = createSpatialGrid();
  const trafficGrid = createSpatialGrid();
  const vehicleRange = Math.max(...traffic.map(car => (car.length ?? 4.56) / 2 + 1.85));
  let candidates = 0;
  let fullScan = 0;
  for (let tick = 0; tick < 180; tick += 1) {
    const time = tick / 20;
    const x = city.spawn.x + tick * 0.38;
    const z = city.spawn.z + Math.sin(tick / 25) * 4;
    indexPositions(peopleGrid, indexedPeople);
    for (const car of indexedTraffic) {
      if (car.state === 'moving' && car.route >= 0) {
        candidates += nearbyIndices(peopleGrid, car.x, car.z, 14).length;
        fullScan += people.length;
      }
    }
    updateTraffic(traffic, 0.05, x, z, x - 25, z, true, people[CROSSING_PEDESTRIAN], people, time);
    updateTraffic(indexedTraffic, 0.05, x, z, x - 25, z, true,
      indexedPeople[CROSSING_PEDESTRIAN], indexedPeople, time, peopleGrid);
    indexPositions(trafficGrid, indexedTraffic);
    for (let index = tick % 4; index < people.length; index += 4) {
      updatePerson(people[index], index, 0.2, x, z, true, time, false, traffic);
      updatePerson(indexedPeople[index], index, 0.2, x, z, true, time,
        false, indexedTraffic, null, trafficGrid, vehicleRange);
    }
  }
  expect(indexedTraffic).toEqual(traffic);
  expect(indexedPeople).toEqual(people);
  expect(candidates).toBeLessThan(fullScan * 0.2);
});
