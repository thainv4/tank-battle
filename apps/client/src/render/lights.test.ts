import { createMatch, MINE, type GameState } from "@tank/core";
import { expect, test } from "vitest";
import { LYING, STANDING } from "./facing.ts";
import { boxOf, lampsOf, shelve, traceShade } from "./lights.ts";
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

test("a headlight only takes the room that it lights up, and nothing out of sight does", () => {
  const view = { x0: -100, y0: -100 };
  const box = (lamp: { x: number; y: number; beam?: number }) =>
    boxOf({ r: 100, ...lamp }, view, 1, 400, 400);
  expect(box({ x: 100, y: 100 })).toEqual({ x: 100, y: 100, w: 200, h: 200 });
  for (const beam of [0, 1, 2.5, -1.3, 40]) {
    const { x, y, w, h } = box({ x: 100, y: 100, beam });
    expect(w * h).toBeLessThan(200 * 200 * 0.4);
    // The lamp itself, the tip of the beam and the ends of its arc.
    const spots = [-0.42, 0, 0.42].map((a) => [Math.cos(beam + a) * 100, Math.sin(beam + a) * 100]);
    for (const [dx = 0, dy = 0] of [[0, 0], ...spots]) {
      expect(200 + dx).toBeGreaterThanOrEqual(x - 1e-6);
      expect(200 + dx).toBeLessThanOrEqual(x + w + 1e-6);
      expect(200 + dy).toBeGreaterThanOrEqual(y - 1e-6);
      expect(200 + dy).toBeLessThanOrEqual(y + h + 1e-6);
    }
  }
  expect(box({ x: 900, y: 0 }).w).toBe(0);
});

test("lamps get a place each on their sheet, without overlaps", () => {
  const sizes = [30, 60, 20, 100, 45, 10, 80].map((w, i) => ({ w, h: 10 + ((i * 17) % 40) }));
  const { placed, height } = shelve(sizes, 100);
  expect(placed.map(({ w, h }) => ({ w, h }))).toEqual(sizes);
  for (const [i, a] of placed.entries()) {
    expect(a.left + a.w).toBeLessThanOrEqual(100);
    expect(a.top + a.h).toBeLessThanOrEqual(height);
    for (const b of placed.slice(i + 1)) {
      const beside = a.left + a.w <= b.left || b.left + b.w <= a.left;
      expect(beside || a.top + a.h <= b.top || b.top + b.h <= a.top).toBe(true);
    }
  }
  expect(shelve([], 100)).toEqual({ placed: [], height: 0 });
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
