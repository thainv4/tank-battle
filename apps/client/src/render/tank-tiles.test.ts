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
  const others = [{ hurt: 1 }, { turn: 2 }, { look: { ...PLAIN_LOOK, pattern: "star" as const } }];
  expect(new Set([{}, ...others].map(keyOf)).size).toBe(4);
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
    for (let i = 0; i < 100; i++) {
      tiles.draw(g, RED, { turn: 1 }, scale, true);
      tiles.prepare(RED, { turn: 1 }, scale);
    }
    const before = made;
    expect(before).toBe(96 * scale);
    for (let turn = 0; turn < 7; turn += 0.03) tiles.draw(g, RED, { turn }, scale, true);
    expect(made).toBe(before);
  }
});
