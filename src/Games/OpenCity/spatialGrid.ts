type Position = {x: number; z: number};

// Fixed buckets reuse their storage across simulation ticks.
export type SpatialGrid = {
  heads: number[];
  next: number[];
  columns: number[];
  rows: number[];
  nearby: number[];
};

const CELL_SIZE = 16;
const BUCKETS = 256;

export function createSpatialGrid(): SpatialGrid {
  'worklet';
  return {heads: Array<number>(BUCKETS).fill(-1), next: [], columns: [], rows: [], nearby: []};
}

function bucket(column: number, row: number) {
  'worklet';
  const key = (column * 31 + row * 13) % BUCKETS;
  return key < 0 ? key + BUCKETS : key;
}

export function indexPositions(grid: SpatialGrid, positions: readonly Position[]) {
  'worklet';
  grid.heads.fill(-1);
  for (let index = 0; index < positions.length; index += 1) {
    const column = Math.floor(positions[index].x / CELL_SIZE);
    const row = Math.floor(positions[index].z / CELL_SIZE);
    const key = bucket(column, row);
    grid.columns[index] = column;
    grid.rows[index] = row;
    grid.next[index] = grid.heads[key];
    grid.heads[key] = index;
  }
}

export function nearbyIndices(grid: SpatialGrid, x: number, z: number, range: number) {
  'worklet';
  const nearby = grid.nearby;
  nearby.length = 0;
  const right = Math.floor((x + range) / CELL_SIZE);
  const bottom = Math.floor((z + range) / CELL_SIZE);
  for (let row = Math.floor((z - range) / CELL_SIZE); row <= bottom; row += 1) {
    for (let column = Math.floor((x - range) / CELL_SIZE); column <= right; column += 1) {
      for (let index = grid.heads[bucket(column, row)]; index >= 0; index = grid.next[index]) {
        if (grid.columns[index] === column && grid.rows[index] === row) {
          nearby.push(index);
        }
      }
    }
  }
  return nearby;
}
