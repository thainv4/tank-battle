import { describe, expect, it } from "vitest";
import { ARENA } from "./data/arena.ts";
import { BOTS } from "./data/bots.ts";
import { hypot } from "./math.ts";
import { lineOfSight } from "./maze.ts";
import { createGame } from "./simulate.ts";
import { startCells } from "./spawn.ts";
import type { GameConfig, GameState, MapStyle, Tank, Wall } from "./types.ts";

const MAPS: MapStyle[] = ["maze", "mixed", "open"];
const SEEDS = Array.from({ length: 150 }, (_, i) => i + 1);
const CELLS = Array.from({ length: ARENA.cols * ARENA.rows }, (_, i) => i);

const config = (over: Partial<GameConfig> = {}): GameConfig => ({
  ...{ rules: "arcade", mode: "ffa", control: "spin", map: "mixed", difficulty: "normal" },
  ...{ items: true, bots: BOTS.length },
  humans: [{ id: "p1", name: "P1", color: "#ffffff" }],
  ...over,
});

function pairs({ tanks }: GameState): [Tank, Tank][] {
  return tanks.flatMap((a, i) => tanks.slice(i + 1).map((b): [Tank, Tank] => [a, b]));
}
const closest = (s: GameState) =>
  Math.min(...pairs(s).map(([a, b]) => hypot(a.x - b.x, a.y - b.y)));
const inSight = (s: GameState) =>
  pairs(s).filter(([a, b]) => lineOfSight(s.maze.walls, a, b)).length;
const total = (rules: GameConfig["rules"], map: MapStyle) =>
  SEEDS.reduce((sum, seed) => sum + inSight(createGame(config({ rules, map }), seed)), 0);

describe("where the tanks start", () => {
  it.each(MAPS)("%s: never in neighbouring cells, not even with a full arena", (map) => {
    const humans = ["p1", "p2"].map((id) => ({ id, name: id, color: "#ffffff" }));
    for (const seed of SEEDS)
      expect(
        closest(createGame(config({ map, humans }), seed)),
        `seed ${seed}`,
      ).toBeGreaterThanOrEqual(2 * ARENA.cell);
  });

  it.each(["maze", "mixed"] as const)("%s: far fewer of them see each other", (map) => {
    expect(total("arcade", map)).toBeLessThan(total("classic", map) / 2);
  });

  it("keeps the order of the cells in the classic rules, as the prototype does", () => {
    expect(startCells([5, 6, 7, 8], [], 3, 0)).toEqual([5, 6, 7]);
  });

  it("goes for the cell that nobody sees", () => {
    // A wall right across the arena, below the top row.
    const wall: Wall = { x: 0, y: ARENA.cell - 3, w: ARENA.width, h: 7 };
    const [corner, sameRow, belowWall] = [0, 5, 5 + 3 * ARENA.cols];
    expect(startCells([corner, sameRow, belowWall], [wall], 2, 200)).toEqual([corner, belowWall]);
  });

  it("moves the tanks closer together rather than leaving one out", () => {
    const cells = startCells(CELLS, [], 40, 200);
    expect(new Set(cells).size).toBe(40);
    expect(() => startCells([1, 2], [], 3, 200)).toThrow(/more tanks/);
  });
});
