import { PLAIN_LOOK } from "@tank/protocol";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { TankTiles, tileOf } from "./tank-tiles.ts";
import { recorder } from "./test-canvas.ts";

const RED = "#ff5544";
let made = 0;
beforeEach(() => {
  made = 0;
  const createElement = () => {
    made++;
    return { width: 0, height: 0, getContext: () => recorder().g };
  };
  vi.stubGlobal("document", { createElement });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

test("the picture and the rest of the turn make up the real angle", () => {
  for (const turn of [0, 0.01, 1, 3.2, -0.02, -9, 50]) {
    const tile = tileOf(RED, { turn }, true);
    const seen = (tile?.pose.turn ?? 0) + (tile?.rest ?? 0);
    expect(Math.cos(seen)).toBeCloseTo(Math.cos(turn));
    expect(Math.sin(seen)).toBeCloseTo(Math.sin(turn));
    expect(Math.abs(tile?.rest ?? 1)).toBeLessThan(0.034);
  }
});

test("whatever shows has a picture of its own", () => {
  const keyOf = (pose: object) => tileOf(RED, { turn: 1, ...pose }, true)?.key;
  const others = [{ turn: 2 }, { look: { ...PLAIN_LOOK, pattern: "star" as const } }];
  expect(new Set([{}, ...others].map(keyOf)).size).toBe(3);
  const cat = { ...PLAIN_LOOK, model: "cat" as const };
  expect(keyOf({ look: cat, hurt: 1 })).not.toBe(keyOf({ look: cat }));
  expect(tileOf("#3f8cff", { turn: 1 }, true)?.key).not.toBe(keyOf({}));
  // Wherever its tracks stopped; while they move, there are a few pictures of them.
  expect(keyOf({ tread: 7 })).toBe(keyOf({}));
  const driving = Array.from({ length: 50 }, (_, i) => tileOf(RED, { turn: 1, tread: i }, false));
  expect(new Set(driving.map((tile) => tile?.key)).size).toBe(4);
});

test("what is over in a moment, or never the same again, is not kept", () => {
  expect(tileOf(RED, { turn: 1, kick: 0.5 }, true)).toBeNull();
  const look = { ...PLAIN_LOOK, model: "cat" as const };
  expect(tileOf(RED, { turn: 1, look }, false)).toBeNull();
  expect(tileOf(RED, { turn: 1, look }, true)).not.toBeNull();
});

test("after a countdown, a tank turns without being painted again, also at another size", () => {
  const tiles = new TankTiles();
  const { g } = recorder();
  for (const scale of [1, 2]) {
    for (let i = 0; i < 300; i++) {
      tiles.draw(g, RED, { turn: 1 }, scale, true);
      tiles.prepare(RED, { turn: 1 }, scale);
    }
    const before = made;
    expect(before).toBe(3 * 96 * scale); // with the marks of one and of two lost lives
    for (const hurt of [0, 1, 2])
      for (let turn = 0; turn < 7; turn += 0.03) tiles.draw(g, RED, { turn, hurt }, scale, true);
    expect(made).toBe(before);
  }
});

test("the marks of lost lives go on top of a tank, one picture for all colours", () => {
  const tiles = new TankTiles();
  const { g, calls } = recorder();
  const shown = () => calls.filter((c) => c.startsWith("drawImage(")).length;
  tiles.draw(g, RED, { turn: 1 }, 1, true);
  expect([made, shown()]).toEqual([1, 1]);
  tiles.draw(g, RED, { turn: 1, hurt: 1 }, 1, true);
  expect([made, shown()]).toEqual([2, 3]);
  tiles.draw(g, "#3f8cff", { turn: 1, hurt: 1 }, 1, true);
  expect([made, shown()]).toEqual([3, 5]);
});

test("the marks are still there for a hit late in the round, when others had to go", () => {
  const tiles = new TankTiles();
  const { g } = recorder();
  const large = 10; // some forty pictures are all there is room for
  for (let i = 0; i < 300; i++) tiles.prepare(RED, { turn: 0 }, large);
  for (let turn = 0; turn < 7; turn += 0.03) tiles.draw(g, RED, { turn }, large, true);
  tiles.draw(g, RED, { turn: 3 }, large, true);
  const before = made;
  tiles.draw(g, RED, { turn: 3, hurt: 1 }, large, true);
  tiles.draw(g, RED, { turn: 3, hurt: 2 }, large, true);
  expect(made).toBe(before);
});

test("an animal needs no new pictures after a hit, either", () => {
  const tiles = new TankTiles();
  const { g } = recorder();
  const look = { ...PLAIN_LOOK, model: "cat" as const };
  for (let i = 0; i < 300; i++) tiles.prepare(RED, { turn: 0, look }, 1);
  const before = made;
  for (const hurt of [0, 1, 2])
    for (let turn = 0; turn < 7; turn += 0.03) tiles.draw(g, RED, { turn, hurt, look }, 1, true);
  expect(made).toBe(before);
});

test("what an animal may need later takes no room from what is there", () => {
  const tiles = new TankTiles();
  const { g } = recorder();
  const look = { ...PLAIN_LOOK, model: "cat" as const };
  const scale = 6; // room for one full turn, not for three
  for (let i = 0; i < 300; i++) tiles.prepare(RED, { turn: 0, look }, scale);
  const before = made;
  for (let turn = 0; turn < 6.2; turn += 0.03) tiles.draw(g, RED, { turn, look }, scale, true);
  expect(made).toBe(before);
});
