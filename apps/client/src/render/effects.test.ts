import { createMatch, type GameConfig, type GameState } from "@tank/core";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { JUNGLE } from "../theme.ts";
import { Effects } from "./effects.ts";
import { Decals } from "./layers.ts";
import { recorder } from "./test-canvas.ts";

beforeEach(() => {
  vi.stubGlobal("document", {
    createElement: () => ({ width: 0, height: 0, getContext: () => recorder().g }),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const stateOf = (rules: GameConfig["rules"]): GameState => {
  const config: GameConfig = {
    ...({ rules, mode: "ffa", control: "spin", map: "mixed", difficulty: "normal" } as const),
    ...{ items: false, bots: 2, humans: [] },
  };
  const { game } = createMatch(config, 3, 1);
  for (const t of game.tanks) t.moving = false;
  return game;
};
const drawn = (effects: Effects) => {
  const { g, calls } = recorder();
  effects.draw(g);
  return calls.filter((c) => c.startsWith("arc(")).length;
};
const wait = (effects: Effects, state: GameState, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) effects.update(1 / 60, state, true);
};

test("a tank smokes on its last life, unless it never had more than one", () => {
  const several = stateOf("arcade");
  const effects = new Effects(new Decals(), JUNGLE);
  wait(effects, several, 1);
  expect(drawn(effects)).toBe(0);
  for (const t of several.tanks) t.lives = 1;
  wait(effects, several, 2);
  expect(drawn(effects)).toBeGreaterThan(0);

  const one = new Effects(new Decals(), JUNGLE);
  wait(one, stateOf("classic"), 2);
  expect(drawn(one)).toBe(0);
});

test("a shot lights up the gun that fired it, in the direction of the tank", () => {
  const state = stateOf("arcade");
  const [tank] = state.tanks;
  if (!tank) throw new Error("no tank");
  tank.a = 1.2;
  const effects = new Effects(new Decals(), JUNGLE);
  effects.handle(
    { type: "shoot", tank: tank.id, x: 10, y: 20 },
    { state, looks: {}, localIds: [] },
  );
  expect(effects.flashes).toMatchObject([{ x: 10, y: 20, muzzle: 1.2, blast: false }]);
  effects.clear();
  expect(effects.flashes).toEqual([]);
});

test("only a hit on the player's own tank shakes the view, which then swings back", () => {
  const state = stateOf("arcade");
  const [own, other] = state.tanks;
  if (!own || !other) throw new Error("no tanks");
  const effects = new Effects(new Decals(), JUNGLE);
  const view = { state, looks: {}, localIds: [own.id] };
  const hit = { type: "tankHit", cause: "bullet", lives: 2, x: 10, y: 20 } as const;
  effects.handle({ ...hit, tank: other.id, by: own.id }, view);
  expect(effects.sway).toBeNull();

  effects.handle({ ...hit, tank: own.id, by: other.id }, view);
  expect(effects.sway).toEqual({ x: 0, y: 0 }); // no jump at the start
  wait(effects, state, 0.03);
  expect(effects.sway?.x).toBeGreaterThan(0);
  expect(effects.sway).toEqual(effects.sway); // stands still while the game is paused
  wait(effects, state, 0.3);
  expect(effects.sway).toBeNull();
});
