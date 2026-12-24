import { ARENA, BRICK_HITS, STEEL, WALL_REMOVAL } from "./data/arena.ts";
import { clamp, hypot } from "./math.ts";
import { nextRandom, pickOne, randomInt, type RngHolder } from "./rng.ts";
import type { MapStyle, Maze, Wall } from "./types.ts";

const { cols: COLS, rows: ROWS, cell: CELL, wall: WT } = ARENA;
/** Sampling distance and wall padding for `lineOfSight`. */
const SIGHT_STEP = 8;
const SIGHT_PAD = 3;

/** Edges of the grid: first all of `hw`, row after row, then all of `vw`. */
const H_EDGES = (ROWS + 1) * COLS;
const EDGES = H_EDGES + ROWS * (COLS + 1);

type Side = "u" | "d" | "l" | "r";

/** Build a connected maze (DFS backtracker), then knock out inner walls according to `style`. */
export function generateMaze(rng: RngHolder, style: MapStyle): Maze {
  const hw = Array.from({ length: ROWS + 1 }, () => Array<boolean>(COLS).fill(true));
  const vw = Array.from({ length: ROWS }, () => Array<boolean>(COLS + 1).fill(true));
  const seen = Array.from({ length: ROWS }, () => Array<boolean>(COLS).fill(false));
  const set = (grid: boolean[][], r: number, c: number, v: boolean) => {
    const row = grid[r];
    if (row) row[c] = v;
  };
  const isFree = (c: number, r: number) => seen[r]?.[c] === false;

  const startC = randomInt(rng, COLS);
  const startR = randomInt(rng, ROWS);
  const stack: [number, number][] = [[startC, startR]];
  set(seen, startR, startC, true);
  for (let top = stack.at(-1); top; top = stack.at(-1)) {
    const [c, r] = top;
    const next: [number, number, Side][] = [];
    if (isFree(c, r - 1)) next.push([c, r - 1, "u"]);
    if (isFree(c, r + 1)) next.push([c, r + 1, "d"]);
    if (isFree(c - 1, r)) next.push([c - 1, r, "l"]);
    if (isFree(c + 1, r)) next.push([c + 1, r, "r"]);
    if (!next.length) {
      stack.pop();
      continue;
    }
    const [nc, nr, side] = pickOne(rng, next);
    if (side === "u") set(hw, r, c, false);
    else if (side === "d") set(hw, r + 1, c, false);
    else if (side === "l") set(vw, r, c, false);
    else set(vw, r, c + 1, false);
    set(seen, nr, nc, true);
    stack.push([nc, nr]);
  }

  const removal = WALL_REMOVAL[style];
  for (let r = 1; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      if (hw[r]?.[c] && nextRandom(rng) < removal) set(hw, r, c, false);
  for (let r = 0; r < ROWS; r++)
    for (let c = 1; c < COLS; c++)
      if (vw[r]?.[c] && nextRandom(rng) < removal) set(vw, r, c, false);

  return { hw, vw, bricks: Array<number>(EDGES).fill(STEEL), walls: buildWalls(hw, vw) };
}

/** Wall rectangles of a maze given its two edge grids. */
export function buildWalls(hw: boolean[][], vw: boolean[][]): Wall[] {
  const walls: Wall[] = [];
  const at = (c: number, r: number, w: number, h: number) =>
    walls.push({ x: c * CELL - WT / 2, y: r * CELL - WT / 2, w, h });
  hw.forEach((row, r) => {
    row.forEach((on, c) => on && at(c, r, CELL + WT, WT));
  });
  vw.forEach((row, r) => {
    row.forEach((on, c) => on && at(c, r, WT, CELL + WT));
  });
  return walls;
}

/** Index in `Maze.bricks` of the edge on which a wall stands. */
export function edgeOf(w: Wall): number {
  const c = Math.round((w.x + WT / 2) / CELL);
  const r = Math.round((w.y + WT / 2) / CELL);
  return w.w > w.h ? r * COLS + c : H_EDGES + r * (COLS + 1) + c;
}

function isBorder(w: Wall): boolean {
  const [c, r] = [Math.round((w.x + WT / 2) / CELL), Math.round((w.y + WT / 2) / CELL)];
  return w.w > w.h ? r === 0 || r === ROWS : c === 0 || c === COLS;
}

/** The walls that no shot takes down. */
export function steelWalls({ walls, bricks }: Maze): Wall[] {
  return walls.filter((w) => bricks[edgeOf(w)] === STEEL);
}

/** Turn about `share` of the inner walls into brick. */
export function layBricks(rng: RngHolder, maze: Maze, share: number): void {
  if (share <= 0) return; // no draws: the prototype does not know bricks
  for (const w of maze.walls)
    if (!isBorder(w) && nextRandom(rng) < share) maze.bricks[edgeOf(w)] = BRICK_HITS;
}

/** Set the hits left of a brick wall; at 0 it is gone. */
export function damageWall(maze: Maze, edge: number, left: number): void {
  maze.bricks[edge] = left;
  if (left > 0) return;
  const flat = edge < H_EDGES;
  const at = flat ? edge : edge - H_EDGES;
  const width = flat ? COLS : COLS + 1;
  const row = (flat ? maze.hw : maze.vw)[Math.floor(at / width)];
  if (!row?.[at % width]) return;
  row[at % width] = false;
  maze.walls = buildWalls(maze.hw, maze.vw);
}

/** Take away the wall between two neighbouring cells. */
export function openWall(maze: Maze, a: number, b: number): void {
  const c = Math.max(a % COLS, b % COLS);
  const r = Math.max(Math.floor(a / COLS), Math.floor(b / COLS));
  const row = (Math.abs(a - b) === 1 ? maze.vw : maze.hw)[r];
  if (row) row[c] = false;
  maze.walls = buildWalls(maze.hw, maze.vw);
}

/**
 * Knock down walls until every one of `cells` can be reached from the others without leaving them.
 * `open` takes away the wall between two cells.
 */
export function connectCells(
  rng: RngHolder,
  maze: Maze,
  cells: readonly number[],
  open: (a: number, b: number) => void = (a, b) => {
    openWall(maze, a, b);
  },
): void {
  for (;;) {
    const reached = flood(maze, cells);
    if (reached.size === cells.length) return;
    const gaps = cells.flatMap((from) =>
      !reached.has(from)
        ? []
        : [from + 1, from + COLS, from - 1, from - COLS]
            .filter((to) => cells.includes(to) && !reached.has(to) && isNeighbour(from, to))
            .map((to) => [from, to] as const),
    );
    open(...pickOne(rng, gaps));
  }
}

/** Cells among `cells` that can be reached from the first one without leaving them. */
function flood(maze: Maze, cells: readonly number[]): Set<number> {
  const seen = new Set(cells.slice(0, 1));
  for (const cell of seen)
    for (const next of openNeighbours(maze, cell)) if (cells.includes(next)) seen.add(next);
  return seen;
}

function isNeighbour(a: number, b: number): boolean {
  return Math.abs(a - b) === COLS || Math.floor(a / COLS) === Math.floor(b / COLS);
}

/** Make the right half the mirror image of the left one, so that neither side has it easier. */
export function mirrorMaze(rng: RngHolder, maze: Maze): void {
  const mirrored = (row: boolean[]) =>
    row.map((on, c) => (c < row.length / 2 ? on : (row[row.length - 1 - c] ?? on)));
  maze.hw = maze.hw.map(mirrored);
  maze.vw = maze.vw.map(mirrored);
  // Halves of two different mazes: some cells may be cut off now.
  const mirrorCell = (cell: number) => cell + COLS - 1 - 2 * (cell % COLS);
  const all = Array.from({ length: COLS * ROWS }, (_, i) => i);
  connectCells(rng, maze, all, (a, b) => {
    openWall(maze, a, b);
    openWall(maze, mirrorCell(a), mirrorCell(b));
  });
  maze.walls = buildWalls(maze.hw, maze.vw);
}

/** Like `mirrorMaze`, for what the walls are made of. */
export function mirrorBricks(maze: Maze): void {
  maze.bricks = maze.bricks.map((left, edge) => {
    const flat = edge < H_EDGES;
    const width = flat ? COLS : COLS + 1;
    const c = (flat ? edge : edge - H_EDGES) % width;
    return c < width / 2 ? left : (maze.bricks[edge + width - 1 - 2 * c] ?? left);
  });
}

/** Index (row * cols + col) of the cell containing a point. */
export function cellIndex(p: { x: number; y: number }): number {
  const c = clamp(Math.floor(p.x / CELL), 0, COLS - 1);
  const r = clamp(Math.floor(p.y / CELL), 0, ROWS - 1);
  return r * COLS + c;
}

/** Centre of a cell given its index. */
export function cellCenter(index: number): { x: number; y: number } {
  return { x: ((index % COLS) + 0.5) * CELL, y: (Math.floor(index / COLS) + 0.5) * CELL };
}

/** Cells directly reachable from `index`, in the fixed order up, down, left, right. */
export function openNeighbours(maze: Maze, index: number): number[] {
  const c = index % COLS;
  const r = Math.floor(index / COLS);
  const out: number[] = [];
  if (r > 0 && !maze.hw[r]?.[c]) out.push(index - COLS);
  if (r < ROWS - 1 && !maze.hw[r + 1]?.[c]) out.push(index + COLS);
  if (c > 0 && !maze.vw[r]?.[c]) out.push(index - 1);
  if (c < COLS - 1 && !maze.vw[r]?.[c + 1]) out.push(index + 1);
  return out;
}

/**
 * BFS from `from` to the nearest goal cell. Returns the first cell to enter, or null when
 * there is no goal, no path, or `from` already is a goal. Never enters cells that `allowed` denies.
 */
export function nextStep(
  maze: Maze,
  from: number,
  goals: readonly number[],
  allowed: (cell: number) => boolean = () => true,
): number | null {
  if (!goals.length || goals.includes(from)) return null;
  const prev = Array<number>(COLS * ROWS).fill(-1);
  prev[from] = from;
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const cell = queue[head] as number;
    if (goals.includes(cell)) {
      let cur = cell;
      while (prev[cur] !== from) cur = prev[cur] as number;
      return cur;
    }
    for (const n of openNeighbours(maze, cell))
      if (prev[n] === -1 && allowed(n)) {
        prev[n] = cell;
        queue.push(n);
      }
  }
  return null;
}

/** True when no wall lies between two points (sampled every few px). */
export function lineOfSight(
  walls: readonly Wall[],
  a: { x: number; y: number },
  b: { x: number; y: number },
): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const n = Math.ceil(hypot(dx, dy) / SIGHT_STEP);
  for (let i = 1; i < n; i++) {
    const px = a.x + (dx * i) / n;
    const py = a.y + (dy * i) / n;
    for (const w of walls)
      if (
        px > w.x - SIGHT_PAD &&
        px < w.x + w.w + SIGHT_PAD &&
        py > w.y - SIGHT_PAD &&
        py < w.y + w.h + SIGHT_PAD
      )
        return false;
  }
  return true;
}
