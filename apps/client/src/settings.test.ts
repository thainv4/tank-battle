import { expect, test } from "vitest";
import { choose, DEFAULTS, shown, parseSettings, toGameConfig } from "./settings.ts";

test("stored settings survive a round trip", () => {
  const s = { ...DEFAULTS, mode: "duo" as const, bots: 0, items: false, sound: false };
  expect(parseSettings(JSON.stringify(s))).toEqual(s);
});

test.each([null, "", "{", "[]", "7", '{"bots":99,"control":"fly","sound":"yes","x":1}'])(
  "bad storage content %j falls back to defaults",
  (raw) => {
    expect(parseSettings(raw)).toEqual(DEFAULTS);
  },
);

test("the menu shows when the sound is off, and turning up either volume brings it back", () => {
  const muted = { ...DEFAULTS, sound: false };
  expect(shown(muted)).toMatchObject({ effects: 0, music: 0 });
  expect(shown(DEFAULTS)).toEqual(DEFAULTS);
  // The level it had before: choosing it again has to work, too.
  expect(choose(muted, "effects", DEFAULTS.effects)).toEqual(DEFAULTS);
  expect(choose(muted, "music", 0).sound).toBe(false);
  expect(choose(muted, "map", "open").sound).toBe(false);
});

test("teams: two against two, with the people of this device on the same side", () => {
  const config = (mode: "watch" | "solo" | "duo") => {
    const c = toGameConfig({ ...DEFAULTS, format: "teams", mode, bots: 6 });
    return [c.mode, c.bots, ...c.humans.map((h) => h.side)];
  };
  expect(config("watch")).toEqual(["teams", 4]);
  expect(config("solo")).toEqual(["teams", 3, "A"]);
  expect(config("duo")).toEqual(["teams", 2, "A", "A"]);
});

test("survival is one person against the waves, whatever else was chosen", () => {
  const s = { ...DEFAULTS, format: "survival", mode: "duo", map: "maze", bots: 5 } as const;
  expect(toGameConfig(s)).toMatchObject({ mode: "survival", map: "mixed", bots: 0, ghosts: false });
  expect(toGameConfig(s).humans).toHaveLength(1);
});

test("watching always has at least two bots; other modes add their humans", () => {
  expect(toGameConfig({ ...DEFAULTS, bots: 0 }).bots).toBe(2);
  expect(toGameConfig({ ...DEFAULTS, mode: "solo", bots: 0 })).toMatchObject({
    bots: 0,
    humans: [{ id: "p1" }],
  });
  expect(toGameConfig({ ...DEFAULTS, mode: "duo" }).humans).toHaveLength(2);
});
