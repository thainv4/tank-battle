import { expect, test } from "vitest";
import { angleDiff, atan2, cos, hypot, sin } from "./math.ts";
import { nextRandom } from "./rng.ts";

const rng = { rng: 1 };
const within = (range: number) => (nextRandom(rng) * 2 - 1) * range;

test("the portable functions agree with the built-in ones to about 15 digits", () => {
  for (let i = 0; i < 200_000; i++) {
    const a = within(i % 2 ? 10 : 2000);
    expect(Math.abs(sin(a) - Math.sin(a))).toBeLessThan(4e-14);
    expect(Math.abs(cos(a) - Math.cos(a))).toBeLessThan(4e-14);
    const [x, y] = [within(900), within(900)];
    expect(Math.abs(atan2(y, x) - Math.atan2(y, x))).toBeLessThan(1e-14);
    expect(Math.abs(hypot(x, y) - Math.hypot(x, y))).toBeLessThan(1e-12);
  }
});

test("exact where it matters: axes, zero, and either side of π", () => {
  expect([sin(0), cos(0), hypot(3, 4)]).toEqual([0, 1, 5]);
  expect([atan2(0, 1), atan2(1, 0), atan2(0, -1), atan2(-1, 0), atan2(0, 0)]).toEqual([
    0,
    Math.PI / 2,
    Math.PI,
    -Math.PI / 2,
    0,
  ]);
  expect(atan2(-1e-9, -1)).toBeCloseTo(-Math.PI, 8);
  expect(angleDiff(Math.PI - 0.1, -Math.PI + 0.1)).toBeCloseTo(-0.2, 12);
});
