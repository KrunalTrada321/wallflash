export const TOTAL_LEVELS = 50;
export const LEVEL_PROGRESS_KEY = '@twinsconnect_level';
export const CURRENT_LEVEL_KEY = '@twinsconnect_current_level';

const THEMES = [
  ['🍎', '🍌', '🍉', '🍇', '🍓', '🍒', '🍑', '🍍'],
  ['🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼'],
  ['🚗', '🚕', '🚙', '🚌', '🚓', '🚑', '🚒', '🚜'],
  ['⚽', '🏀', '🏈', '⚾', '🎾', '🏐', '🏉', '🎱'],
  ['☀️', '🌙', '☁️', '❄️', '⚡', '🔥', '💧', '🌈'],
  ['❤️', '💙', '💚', '💛', '💜', '🖤', '🤍', '🤎'],
  ['😀', '😍', '😎', '🥶', '🤠', '🤡', '👽', '👻'],
  ['🍔', '🍕', '🌭', '🌮', '🍣', '🍩', '🍪', '🍫'],
  ['🌍', '🌕', '🪐', '☄️', '🌟', '🚀', '🛸', '🛰️'],
  ['💎', '🔮', '💍', '👑', '🪙', '🛡️', '⚔️', '🗝️'],
  ['🐟', '🐠', '🐡', '🦈', '🐙', '🦀', '🦞', '🦑'],
  ['🦅', '🦆', '🦉', '🦇', '🦜', '🦚', '🦢', '🦩'],
  ['🌲', '🌳', '🌴', '🌵', '🌾', '🌿', '🍀', '🍁'],
  ['🌷', '🌸', '🌹', '🌺', '🌻', '🌼', '🥀', '🪷'],
  ['🎵', '🎶', '🎸', '🎷', '🎺', '🎻', '🥁', '🎼'],
  ['💻', '⌨️', '🖱️', '🖨️', '📱', '📠', '📺', '📻'],
  ['🥑', '🥥', '🥝', '🥭', '🍏', '🍐', '🍈', '🍋'],
  ['🥦', '🥬', '🥒', '🌶️', '🌽', '🥕', '🥔', '🧅'],
  ['🎃', '👻', '💀', '☠️', '🦇', '🕷️', '🕸️', '🧛'],
  ['🚁', '✈️', '⛵', '🚤', '🛳️', '🚶', '🚆', '🚇'],
  ['👕', '👖', '👗', '👘', '👙', '👚', '👔', '🧦'],
  ['👓', '🕶️', '🎩', '🧢', '👒', '🎒', '👜', '👜'],
  ['🦁', '🐯', '🦍', '🐘', '🦏', '🦒', '🦓', '🦛'],
  ['🦋', '🐛', '🐝', '🐞', '🦗', '🦟', '🐢', '🐍'],
  ['🔨', '⛏️', '🛠️', '🗡️', '🔫', '🏹', '🔧', '🪓'],
];
const PAIR_COLORS = ['#FF8A78', '#6BE4CA', '#7FA9FF', '#FFD27E', '#C49BFF', '#FFA874', '#F68FCC', '#C2E976'];

export type Cell = { x: number; y: number };
type Pair = { id: string; icon: string; color: string; start: Cell; end: Cell };
export type Puzzle = { size: number; pairs: Pair[]; endpoints: Record<number, Pair> };
export type Paths = Partial<Record<string, Cell[]>>;

export function readLevel(value: string | null, max: number) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(max, Math.floor(number))) : 0;
}

export function getLevelSize(level: number) {
  return Math.min(10, 4 + Math.floor(level / 5));
}

export function getLevelIcon(level: number) {
  return THEMES[level % THEMES.length][0];
}

const key = (cell: Cell, size: number) => cell.y * size + cell.x;
const sameCell = (a: Cell, b: Cell) => a.x === b.x && a.y === b.y;

export function makePuzzle(level: number): Puzzle {
  const size = getLevelSize(level);
  const pairCount = Math.min(size + Math.floor(level / 8), 8);
  const path = Array.from({ length: size * size }, (_, index) => {
    const y = Math.floor(index / size);
    const col = index % size;
    return { x: y % 2 ? size - 1 - col : col, y };
  });
  let seed = level + 301;
  const random = (limit: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * limit);
  };

  // Rewire an end of the route without disconnecting it or visiting any cell twice.
  // Splitting this route into pairs guarantees a solution that covers the whole board.
  for (let turn = 0; turn < size * size * 4; turn++) {
    if (random(2)) path.reverse();
    const neighbors = [];
    for (let index = 2; index < path.length; index++) {
      if (Math.abs(path[0].x - path[index].x) + Math.abs(path[0].y - path[index].y) === 1) {
        neighbors.push(index);
      }
    }
    if (neighbors.length) {
      const pivot = neighbors[random(neighbors.length)];
      path.splice(0, pivot, ...path.slice(0, pivot).reverse());
    }
  }

  const lengths = Array<number>(pairCount).fill(Math.floor(path.length / pairCount));
  const offset = random(pairCount);
  for (let index = 0; index < path.length % pairCount; index++) {
    lengths[(offset + index) % pairCount]++;
  }

  const endpoints: Puzzle['endpoints'] = {};
  let startIndex = 0;
  const pairs = lengths.map((length, index) => {
    const pair = {
      id: String(index),
      icon: THEMES[level % THEMES.length][index],
      color: PAIR_COLORS[index],
      start: path[startIndex],
      end: path[startIndex + length - 1],
    };
    startIndex += length;
    endpoints[key(pair.start, size)] = pair;
    endpoints[key(pair.end, size)] = pair;
    return pair;
  });
  return { size, pairs, endpoints };
}

function isConnected(pair: Pair, path: Cell[]) {
  if (path.length < 2) return false;
  const destination = sameCell(path[0], pair.start) ? pair.end : pair.start;
  return sameCell(path[path.length - 1], destination);
}

export function getBoardProgress(puzzle: Puzzle, paths: Paths) {
  const connected = new Set<string>();
  let filled = 0;
  for (const pair of puzzle.pairs) {
    const path = paths[pair.id];
    if (path) {
      filled += path.length;
      if (isConnected(pair, path)) connected.add(pair.id);
    }
  }
  return { connected, filled };
}

export function startStroke(puzzle: Puzzle, paths: Paths, cell: Cell) {
  const endpoint = puzzle.endpoints[key(cell, puzzle.size)];
  if (endpoint) {
    const path = paths[endpoint.id];
    return {
      pair: endpoint,
      paths: path?.length === 1 && sameCell(path[0], cell) ? paths : { ...paths, [endpoint.id]: [cell] },
    };
  }
  for (const pair of puzzle.pairs) {
    const path = paths[pair.id];
    const index = path?.findIndex(step => sameCell(step, cell)) ?? -1;
    if (path && index >= 0) {
      return {
        pair,
        paths: index === path.length - 1 ? paths : { ...paths, [pair.id]: path.slice(0, index + 1) },
      };
    }
  }
  return null;
}

function cellsBetween(from: Cell, to: Cell) {
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  const sx = Math.sign(to.x - from.x);
  const sy = Math.sign(to.y - from.y);
  const steps: Cell[] = [];
  let x = 0;
  let y = 0;
  while (x < dx || y < dy) {
    if (x < dx && (y === dy || (2 * x + 1) * dy <= (2 * y + 1) * dx)) x++;
    else y++;
    steps.push({ x: from.x + x * sx, y: from.y + y * sy });
  }
  return steps;
}

export function extendStroke(puzzle: Puzzle, paths: Paths, pair: Pair, target: Cell) {
  const previous = paths[pair.id];
  if (!previous?.length) return null;
  const steps = cellsBetween(previous[previous.length - 1], target);
  let path = [...previous];
  let changed = false;
  let cut = false;
  let connected = false;
  const next = { ...paths };
  for (const cell of steps) {
    const existing = path.findIndex(step => sameCell(step, cell));
    if (existing >= 0) {
      path = path.slice(0, existing + 1);
      changed = true;
      continue;
    }

    if (isConnected(pair, path)) break;
    const endpoint = puzzle.endpoints[key(cell, puzzle.size)];
    if (endpoint && endpoint !== pair) break;

    for (const other of puzzle.pairs) {
      if (other === pair) continue;
      const otherPath = next[other.id];
      const crossed = otherPath?.findIndex(step => sameCell(step, cell)) ?? -1;
      if (otherPath && crossed >= 0) {
        next[other.id] = otherPath.slice(0, crossed);
        cut = true;
      }
    }

    path.push(cell);
    changed = true;
    if (endpoint === pair) {
      connected = true;
      break;
    }
  }
  if (!changed) return null;
  next[pair.id] = path;
  return { paths: next, length: path.length, connected, cut };
}
