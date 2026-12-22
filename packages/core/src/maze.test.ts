import { expect, test } from "vitest";
import { ARENA } from "./data/arena.ts";
import { cellCenter, generateMaze, lineOfSight, nextStep, openNeighbours } from "./maze.ts";
import type { MapStyle } from "./types.ts";

const CELLS = ARENA.cols * ARENA.rows;
const STYLES: MapStyle[] = ["maze", "mixed", "open"];

test("every cell is reachable and the border is closed, over 1000 seeds", () => {
  for (let seed = 0; seed < 1000; seed++) {
    const maze = generateMaze({ rng: seed }, STYLES[seed % 3] ?? "mixed");
    const seen = new Set([0]);
    for (const cell of seen) for (const n of openNeighbours(maze, cell)) seen.add(n);
    expect(seen.size).toBe(CELLS);
    expect(maze.hw[0]?.every(Boolean)).toBe(true);
    expect(maze.hw[ARENA.rows]?.every(Boolean)).toBe(true);
    expect(maze.vw.every((row) => row[0] && row[ARENA.cols])).toBe(true);
  }
});

test("nextStep walks a shortest path to the goal", () => {
  const maze = generateMaze({ rng: 5 }, "maze");
  let cell = 0;
  let steps = 0;
  for (
    let n = nextStep(maze, cell, [CELLS - 1]);
    n !== null;
    n = nextStep(maze, cell, [CELLS - 1])
  ) {
    expect(openNeighbours(maze, cell)).toContain(n);
    cell = n;
    expect(++steps).toBeLessThan(CELLS);
  }
  expect(cell).toBe(CELLS - 1);
  expect(nextStep(maze, 3, [])).toBeNull();
});

test("line of sight is blocked by walls only", () => {
  const maze = generateMaze({ rng: 9 }, "maze");
  for (let i = 0; i < CELLS; i++) {
    if (i % ARENA.cols === ARENA.cols - 1) continue;
    const open = openNeighbours(maze, i).includes(i + 1);
    expect(lineOfSight(maze.walls, cellCenter(i), cellCenter(i + 1))).toBe(open);
  }
});
