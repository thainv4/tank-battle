import { TANK_COLORS } from "@tank/core";
import { expect, test } from "vitest";
import {
  choose,
  DEFAULTS,
  describeMatch,
  effective,
  hiddenDeviceOptions,
  pickColor,
  shown,
  parseSettings,
  toGameConfig,
} from "./settings.ts";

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

test("settings stored before there were any for the device keep what they had", () => {
  const old = '{"format":"teams","control":"free","bots":3,"effects":0,"music":2,"sound":true}';
  expect(parseSettings(old)).toEqual({
    ...DEFAULTS,
    ...{ format: "teams", control: "free", bots: 3, effects: 0, music: 2 },
  });
  expect(parseSettings('{"motion":"wild","buttons":9,"hand":"foot","vibration":1}')).toEqual(
    DEFAULTS,
  );
  expect(parseSettings('{"graphics":"ultra","weather":"snow"}')).toEqual(DEFAULTS);
  const own = {
    ...{ ...DEFAULTS, motion: "less", buttons: 2, hand: "right", vibration: false },
    ...{ graphics: "low", weather: false },
  } as const;
  expect(parseSettings(JSON.stringify(own))).toEqual(own);
});

test("the look of the map is stored next to the density of its walls, which kept its old name", () => {
  const old = '{"map":"open","target":5}';
  expect(parseSettings(old)).toEqual({ ...DEFAULTS, map: "open", target: 5 });
  const snowy = { ...DEFAULTS, map: "open", scene: "snow" } as const;
  expect(parseSettings(JSON.stringify(snowy))).toEqual(snowy);
  for (const scene of ["moon", "toString", 3, null])
    expect(parseSettings(JSON.stringify({ scene }))).toEqual(DEFAULTS);
  expect(toGameConfig(snowy)).toEqual(toGameConfig({ ...DEFAULTS, map: "open" }));
});

test("the summary names what matters, and only that", () => {
  expect(describeMatch(DEFAULTS)).toBe("Xoay liên tục · Cân bằng · 6 xe AI · AI vừa");
  expect(describeMatch({ ...DEFAULTS, bots: 0, mode: "duo", items: false, target: 3 })).toBe(
    "Xoay liên tục · 2 người · Cân bằng · Không có xe AI · Không vật phẩm · Thắng trước 3 ván",
  );
  expect(describeMatch({ ...DEFAULTS, format: "teams" })).toBe("Xoay liên tục · Cân bằng · AI vừa");
  expect(describeMatch({ ...DEFAULTS, format: "survival", target: 5 })).toBe("Xoay liên tục");
});

test("settings for touch buttons are only offered where there are some", () => {
  expect(hiddenDeviceOptions({ vibrates: true, touch: true })).toEqual([]);
  expect(hiddenDeviceOptions({ vibrates: false, touch: true })).toEqual(["vibration"]);
  expect(hiddenDeviceOptions({ vibrates: true, touch: false })).toEqual([
    ...["vibration", "buttons", "hand"],
  ]);
});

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
  const config = (mode: "solo" | "duo") => {
    const c = toGameConfig({ ...DEFAULTS, format: "teams", mode, bots: 6 });
    return [c.mode, c.bots, ...c.humans.map((h) => h.side)];
  };
  expect(config("solo")).toEqual(["teams", 3, "A"]);
  expect(config("duo")).toEqual(["teams", 2, "A", "A"]);
});

test("capture the flag: two against two, and one round is the match", () => {
  const s = { ...DEFAULTS, format: "ctf", bots: 6, target: 5 } as const;
  expect(toGameConfig(s)).toMatchObject({ mode: "ctf", bots: 3, humans: [{ side: "A" }] });
  expect(effective(s).target).toBe(1);
});

test("survival is one person against the waves, whatever else was chosen", () => {
  const s = { ...DEFAULTS, format: "survival", mode: "duo", map: "maze", bots: 5 } as const;
  expect(toGameConfig(s)).toMatchObject({ mode: "survival", map: "mixed", bots: 0, ghosts: false });
  expect(toGameConfig(s).humans).toHaveLength(1);
});

test("whoever had chosen to watch the bots, which is gone, now drives", () => {
  expect(parseSettings('{"mode":"watch","bots":3}')).toEqual({
    ...DEFAULTS,
    mode: "solo",
    bots: 3,
  });
});

test("every mode adds its humans to the bots", () => {
  expect(toGameConfig({ ...DEFAULTS, mode: "solo", bots: 0 })).toMatchObject({
    bots: 0,
    humans: [{ id: "p1" }],
  });
  expect(toGameConfig({ ...DEFAULTS, mode: "duo" }).humans).toHaveLength(2);
});

test("both people at this device keep their colours, which are never the same", () => {
  const [first, second] = DEFAULTS.colors;
  const other = TANK_COLORS[8].color;
  const colors = (raw: unknown) => parseSettings(JSON.stringify({ colors: raw })).colors;
  expect(colors([other, first])).toEqual([other, first]);
  for (const raw of [[other, other], [other], ["red", other], "x", null, {}])
    expect(colors(raw)).toEqual(DEFAULTS.colors);
  expect(pickColor(DEFAULTS, 0, other).colors).toEqual([other, second]);
  expect(pickColor(DEFAULTS, 1, other).colors).toEqual([first, other]);
  expect(pickColor(DEFAULTS, 0, first).colors).toEqual([first, second]);
  // Somebody playing alone may want the colour that is kept for the other one.
  expect(pickColor(DEFAULTS, 0, second).colors).toEqual([second, first]);
  expect(pickColor(DEFAULTS, 1, first).colors).toEqual([second, first]);
  const { humans } = toGameConfig({ ...DEFAULTS, mode: "duo", colors: [other, first] });
  expect(humans.map((h) => h.color)).toEqual([other, first]);
});
