import { createMatch, MINE, type GameState } from "@tank/core";
import { expect, test } from "vitest";
import { LYING, STANDING } from "./facing.ts";
import { lampsOf, traceShade } from "./lights.ts";
import { recorder } from "./test-canvas.ts";

const newState = (): GameState =>
  createMatch(
    {
      ...({ rules: "arcade", mode: "ffa", control: "spin", map: "mixed" } as const),
      ...{ difficulty: "normal", items: false, bots: 2, humans: [] },
    },
    3,
    1,
  ).game;

test("every living tank has a headlight that points where it looks", () => {
  const state = newState();
  state.pickups = [];
  const lamps = lampsOf({ state }, [{ x: 100, y: 50, a: Math.PI / 2 }], [], LYING);
  expect(lamps).toHaveLength(1);
  expect(lamps[0]).toMatchObject({ beam: Math.PI / 2 });
  expect(lamps[0]?.y).toBeGreaterThan(50);
  expect(lamps[0]?.x).toBeCloseTo(100);
});

test("lamps are where things are seen, and a mine shines once it is armed", () => {
  const state = newState();
  state.pickups = [];
  const mine = { id: 1, x: 200, y: 80, owner: "", age: 0, dead: false };
  state.mines = [mine];
  expect(lampsOf({ state }, [], [], STANDING)).toEqual([]);
  mine.age = MINE.armTime + 0.1;
  expect(lampsOf({ state }, [], [], STANDING)).toMatchObject([STANDING.at(mine)]);
});

test("a blast fades", () => {
  const state = newState();
  state.pickups = [];
  const at = (life: number) =>
    lampsOf({ state }, [], [{ x: 0, y: 0, r: 300, blast: true, life, max: 1 }], LYING)[0];
  expect(at(0.9)?.strength).toBeGreaterThan(at(0.3)?.strength ?? 1);
  expect(at(0.9)?.glare).toBeGreaterThan(at(0.3)?.glare ?? 1);
});

/** The corners of the shade behind a wall. */
function shade(wall: readonly [number, number, number, number]): [number, number][] {
  const { g, calls } = recorder();
  traceShade(g, { x: 0, y: 0, r: 100 }, wall);
  return calls
    .filter((c) => /^(move|line)To/.test(c))
    .map((c) => c.slice(7, -1).split(",").map(Number) as [number, number]);
}
/** Twice the area; its sign says which way round the corners go. */
const area = (points: readonly [number, number][]) =>
  points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length] ?? [x, y];
    return sum + x * ny - nx * y;
  }, 0);

test("a wall throws its shadow away from the light, always traced the same way round", () => {
  const walls = [
    [30, -20, 30, 20],
    [30, 20, 30, -20],
    [-20, -40, 20, -40],
    [-50, 10, -50, 60],
  ] as const;
  for (const wall of walls) {
    const points = shade(wall);
    expect(points).toHaveLength(5);
    expect(area(points)).toBeLessThan(0);
    for (const [x, y] of points.slice(2)) expect(Math.hypot(x, y)).toBeGreaterThan(200);
  }
  expect(shade([200, 0, 200, 80])).toEqual([]); // out of reach
});
