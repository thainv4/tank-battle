import { expect, test } from "vitest";
import { LYING, STANDING, type Facing } from "./facing.ts";
import { paintShell, Particles, type Chunk } from "./particles.ts";
import { recorder } from "./test-canvas.ts";

const run = (particles: Particles, seconds: number): Chunk[] => {
  const landed: Chunk[] = [];
  for (let t = 0; t < seconds; t += 1 / 60) particles.update(1 / 60, (c) => landed.push(c));
  return landed;
};
/** How many calls it takes to draw them. */
const drawn = (particles: Particles, facing: Facing = LYING) => {
  const { g, calls } = recorder();
  particles.drawLow(g, facing);
  particles.draw(g, facing);
  return calls;
};
/** Where the circles are. */
const circles = (calls: readonly string[]) =>
  calls
    .filter((c) => c.startsWith("arc("))
    .map((c) => c.slice(4).split(",").slice(0, 2).map(Number) as [x: number, y: number]);

test("an explosion is over soon, and leaves some of its wreckage on the ground", () => {
  const particles = new Particles();
  const nothing = drawn(particles).length;
  particles.explode(100, 100, 1, ["#ff0000"]);
  expect(drawn(particles).length).toBeGreaterThan(nothing + 100);
  expect(particles.flashes).toHaveLength(1);
  const landed = run(particles, 4);
  expect(drawn(particles)).toHaveLength(nothing);
  expect(particles.flashes).toHaveLength(0);
  expect(landed.length).toBeGreaterThan(0);
  expect(landed.length).toBeLessThan(12);
  for (const chunk of landed) expect(chunk.z).toBe(0);
});

test("many at once stay within what a phone can draw", () => {
  const particles = new Particles();
  for (let i = 0; i < 100; i++) particles.explode(i, i, 1, ["#ff0000"]);
  run(particles, 0.1);
  // Three circles for each puff, and one for each blast wave.
  expect(circles(drawn(particles)).length).toBeLessThanOrEqual(280 * 3 + 100);
});

test.each([
  ["lying", LYING],
  ["standing", STANDING],
])("smoke rises on the screen from where the tank is seen, arena %s", (_, facing) => {
  const particles = new Particles();
  const tank = { x: 300, y: 200, a: 0 };
  particles.soot(tank);
  const { x, y } = facing.at(tank);
  const [first] = circles(drawn(particles, facing));
  run(particles, 0.5);
  const [later] = circles(drawn(particles, facing));
  expect(Math.hypot((first?.[0] ?? 0) - x, (first?.[1] ?? 0) - y)).toBeLessThan(30);
  // Chance decides how far: from 4.6 to 11.1.
  expect(later?.[1]).toBeLessThan((first?.[1] ?? 0) - 4);
  expect(Math.abs((later?.[0] ?? 0) - (first?.[0] ?? 0))).toBeLessThan(6);
});

test("a bullet trails the colour of who fired it", () => {
  const { g, calls } = recorder();
  paintShell(g, { x: 50, y: 10 }, { x: 10, y: 10 }, "#3f8cff");
  expect(calls).toContain('stop(0,"#3f8cff")');
  expect(calls).toContain('stop(1,"#3f8cff00")');
});
