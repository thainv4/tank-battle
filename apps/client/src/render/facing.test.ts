import { ARENA, createMatch, type GameConfig } from "@tank/core";
import { expect, test } from "vitest";
import { Controls } from "../input/controls.ts";
import { LYING, STANDING } from "./facing.ts";
import { segmentsOf } from "./maps/bake.ts";

const FACINGS = [LYING, STANDING];

test("the whole arena is seen, whichever way it lies", () => {
  for (const { at, width, height } of FACINGS)
    for (const x of [0, ARENA.width])
      for (const y of [0, ARENA.height]) {
        const seen = at({ x, y });
        expect([0, width]).toContain(seen.x);
        expect([0, height]).toContain(seen.y);
      }
});

test("a canvas is turned the same way as single points", () => {
  for (const { at, matrix } of FACINGS) {
    const [a, b, c, d, e, f] = matrix;
    const [x, y] = [123, 45];
    expect(at({ x, y })).toEqual({ x: a * x + c * y + e, y: b * x + d * y + f });
  }
});

test("a tank goes where its picture points", () => {
  for (const { at, turn } of FACINGS)
    for (const a of [0, 1, 2.5, -2]) {
      const from = at({ x: 100, y: 200 });
      const to = at({ x: 100 + Math.cos(a), y: 200 + Math.sin(a) });
      expect(to.x - from.x).toBeCloseTo(Math.cos(a + turn));
      expect(to.y - from.y).toBeCloseTo(Math.sin(a + turn));
    }
});

test("the tank goes the way the stick is pushed, whichever way the phone is held", () => {
  for (const { at, turn } of FACINGS)
    for (const push of [
      { x: 1, y: 0 },
      { x: 0, y: -1 },
      { x: -0.6, y: 0.8 },
    ]) {
      const controls = new Controls();
      controls.turn = turn;
      Object.assign(controls.stick, push);
      const angle = controls.read("solo", "free").p1?.angle ?? NaN;
      expect(Math.abs(angle)).toBeLessThanOrEqual(Math.PI);
      const from = at({ x: 300, y: 300 });
      const to = at({ x: 300 + Math.cos(angle), y: 300 + Math.sin(angle) });
      expect(to.x - from.x).toBeCloseTo(push.x);
      expect(to.y - from.y).toBeCloseTo(push.y);
    }
});

test("walls are seen where the game has them", () => {
  const config: GameConfig = {
    ...{ rules: "arcade", mode: "ffa", control: "spin", map: "mixed", difficulty: "normal" },
    ...{ items: true, bots: 3, humans: [], ghosts: false },
  };
  const { maze } = createMatch(config, 3, 1).game;
  const middle = ({ x, y, flat }: { x: number; y: number; flat: boolean }) => ({
    x: x + (flat ? ARENA.cell / 2 : 0),
    y: y + (flat ? 0 : ARENA.cell / 2),
  });
  const [lying, standing] = [segmentsOf(maze), segmentsOf(maze, true)];
  expect(standing.map(middle)).toEqual(lying.map((wall) => STANDING.at(middle(wall))));
  expect(standing.map((wall) => wall.left)).toEqual(lying.map((wall) => wall.left));
  expect(standing.every((wall, i) => wall.flat !== lying[i]?.flat)).toBe(true);
});
