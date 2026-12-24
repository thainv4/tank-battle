import { expect, test } from "vitest";
import { botInput } from "./bot.ts";
import { ARENA, BRICK_HITS, STEEL } from "./data/arena.ts";
import { BOTS } from "./data/bots.ts";
import { TANK } from "./data/tank.ts";
import { buildWalls, cellCenter, damageWall, edgeOf, openNeighbours } from "./maze.ts";
import { createGame, step } from "./simulate.ts";
import type { GameConfig, GameEvent, GameState, Tank } from "./types.ts";

const config: GameConfig = {
  ...{ rules: "arcade", control: "free", map: "maze", difficulty: "normal", items: false, bots: 0 },
  humans: ["a", "b"].map((id) => ({ id, name: id, color: "red" })),
};
/** One wall between the cells 35 and 36, tank a on its left; b waits far away. */
function range(hits: number): { s: GameState; a: Tank; edge: number } {
  const s = createGame(config, 1);
  const { maze } = s;
  for (const grid of [maze.hw, maze.vw]) for (const row of grid) row.fill(false);
  (maze.vw[3] as boolean[])[3] = true;
  maze.walls = buildWalls(maze.hw, maze.vw);
  const [wall] = maze.walls;
  if (!wall) throw new Error("no wall");
  const edge = edgeOf(wall);
  maze.bricks.fill(STEEL);
  maze.bricks[edge] = hits;
  const [a, b] = s.tanks as [Tank, Tank];
  Object.assign(a, cellCenter(35), { a: 0 });
  Object.assign(b, cellCenter(5));
  return { s, a, edge };
}
const shoot = (s: GameState): GameEvent[] => {
  const { x, y } = cellCenter(35);
  s.bullets.push({
    ...{ id: s.nextId++, x: x + 20, y, vx: 300, vy: 0 },
    ...{ owner: "a", age: 1, dead: false },
  });
  const out: GameEvent[] = [];
  for (let i = 0; i < 12; i++) out.push(...step(s));
  return out.filter((e) => e.type === "wallHit");
};

test("a brick wall falls at the second shot, and the way is free", () => {
  const { s, a, edge } = range(BRICK_HITS);
  expect(shoot(s)).toMatchObject([{ left: 1, x: 240, y: 280 }]);
  expect([s.maze.bricks[edge], s.maze.walls.length]).toEqual([1, 1]);
  expect(openNeighbours(s.maze, 35)).not.toContain(36);
  expect(shoot(s)).toMatchObject([{ left: 0 }]);
  expect([s.maze.bricks[edge], s.maze.walls.length]).toEqual([0, 0]);
  expect(openNeighbours(s.maze, 35)).toContain(36);
  for (let i = 0; i < 60; i++) step(s, { a: { move: true, fire: false, item: false, angle: 0 } });
  expect(a.x).toBeGreaterThan(240 + TANK.radius);
});

test("steel holds", () => {
  const { s } = range(STEEL);
  for (let i = 0; i < 5; i++) expect(shoot(s)).toEqual([]);
  expect(s.maze.walls).toHaveLength(1);
});

test("a missile counts as one shot", () => {
  const { s, a, edge } = range(BRICK_HITS);
  s.missiles.push({ id: 900, x: a.x + 20, y: a.y, a: 0, owner: "a", age: 0, dead: false });
  for (let i = 0; i < 20; i++) step(s);
  expect([s.missiles.length, s.maze.bricks[edge]]).toEqual([0, 1]);
});

test("bots shoot their way through brick, but not at steel", () => {
  const aims = (hits: number) => {
    const { s, a } = range(hits);
    Object.assign(s.tanks[1] as Tank, cellCenter(37));
    a.memory.think = 0;
    botInput(s, "a", "normal", BOTS[0]?.personality);
    return a.memory.aim;
  };
  expect([aims(BRICK_HITS), aims(STEEL)]).toEqual([true, false]);
});

test("every edge finds its way back to its own wall", () => {
  const { maze } = createGame(config, 4);
  const edges = maze.walls.map(edgeOf);
  expect(new Set(edges).size).toBe(edges.length);
  for (const [i, wall] of [...maze.walls].entries()) {
    const copy = structuredClone(maze);
    damageWall(copy, edges[i] ?? 0, 0);
    expect(copy.walls).toEqual(maze.walls.filter((w) => w !== wall));
  }
});

test("some inner walls are brick, the border never is, and the classic rules have none", () => {
  let brick = 0;
  let inner = 0;
  for (let seed = 0; seed < 100; seed++) {
    const { maze } = createGame(config, seed);
    for (const w of maze.walls) {
      const flat = w.w > w.h;
      const at = flat ? w.y : w.x;
      const border = at < 0 || at > (flat ? ARENA.height : ARENA.width) - 10;
      const isBrick = maze.bricks[edgeOf(w)] === BRICK_HITS;
      if (border) expect(isBrick).toBe(false);
      else {
        inner++;
        if (isBrick) brick++;
      }
    }
    const classic = createGame({ ...config, rules: "classic" }, seed).maze;
    expect(classic.bricks.every((n) => n === STEEL)).toBe(true);
  }
  expect(brick / inner).toBeGreaterThan(0.5);
  expect(brick / inner).toBeLessThan(0.7);
});
