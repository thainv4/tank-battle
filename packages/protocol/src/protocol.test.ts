import {
  ARENA,
  damageWall,
  BUFF_IDS,
  createMatch,
  DT,
  noBuffs,
  stepMatch,
  withBots,
  type GameConfig,
  type MatchEvent,
} from "@tank/core";
import { describe, expect, test } from "vitest";
import {
  applySnapshot,
  dailyConfig,
  DEFAULT_ROOM,
  decodeMaze,
  decodeSnapshot,
  encodeInput,
  encodeMaze,
  encodeSnapshot,
  parseInput,
  parseName,
  LOOK_SLOTS,
  LOOKS,
  mayWear,
  parseLook,
  parseRoomCode,
  PLAIN_LOOK,
  parseRoomSettings,
  quantizeInput,
  vietnamDay,
  type SnapshotWire,
} from "./index.ts";

const CONFIG: GameConfig = {
  rules: "arcade",
  control: "spin",
  map: "mixed",
  difficulty: "normal",
  items: true,
  humans: [],
  bots: 6,
};

test("flags, captures and those who come back survive the trip to another browser", () => {
  const { game: far } = createMatch({ ...CONFIG, mode: "ctf", bots: 4 }, 1, 1);
  const match = createMatch({ ...CONFIG, mode: "ctf", bots: 4 }, 1, 1);
  const { ctf, tanks } = match.game;
  const [a, b] = tanks;
  if (!ctf || !a || !b) throw new Error("no flags");
  ctf.score = { A: 2, B: 1 };
  ctf.flags.A = { x: 300, y: 200, carrier: b.id, left: 0 };
  ctf.flags.B = { x: 400.5, y: 100, carrier: null, left: 5 };
  ctf.respawns = [{ id: a.id, left: 2.5 }];
  const wire = JSON.parse(JSON.stringify(encodeSnapshot(match, 9, [], []))) as SnapshotWire;
  const back = decodeSnapshot(
    wire,
    tanks.map((t) => t.id),
  );
  expect(back.ctf).toEqual(ctf);
  applySnapshot(far, back);
  expect(far.ctf).toEqual(ctf);
  const plain = createMatch(CONFIG, 1, 1);
  expect(decodeSnapshot(encodeSnapshot(plain, 1, [], []), []).ctf).toBeNull();
});

describe("input", () => {
  test("survives the round trip", () => {
    const input = quantizeInput({ move: true, fire: false, item: true, angle: -1.23456 });
    expect(input.angle).toBe(-1.235);
    expect(parseInput(encodeInput({ seq: 4, tick: 90, input }))).toEqual({
      seq: 4,
      tick: 90,
      input,
    });
    const spin = { move: false, fire: true, item: false };
    expect(parseInput(encodeInput({ seq: 1, tick: 2, input: spin }))?.input).toEqual(spin);
  });

  test.each([
    [null],
    ["x"],
    [{}],
    [[]],
    [[1, 2]],
    [[1, 2, 8]],
    [[-1, 2, 1]],
    [[1.5, 2, 1]],
    [[1, NaN, 1]],
    [[1, 2, "1"]],
    [[1, 2, 1, null]],
    [[1, 2, 1, 1e9]],
    [[1, 2, 1, 0.5]],
    [[1, 2, 1, 0, 0]],
  ])("malformed %j is refused", (raw) => {
    expect(parseInput(raw)).toBeNull();
  });
});

describe("snapshot", () => {
  test("a decoded snapshot shows the same world, slightly rounded, and stays small", () => {
    const m = createMatch(CONFIG, 3, 4);
    const ids = m.game.tanks.map((t) => t.id);
    const copy = structuredClone(m.game);
    const events: [number, MatchEvent][] = [];
    let largest = 0;
    let seen = 0;
    let hurt = false;
    for (let tick = 1; tick < 3000 && m.phase !== "over"; tick++) {
      for (const e of stepMatch(m, withBots(m.game))) events.push([tick, e]);
      if (tick % 3) continue;
      const text = JSON.stringify(
        encodeSnapshot(
          m,
          tick,
          ids.map(() => 0),
          events.splice(0),
        ),
      );
      largest = Math.max(largest, text.length);
      const s = decodeSnapshot(JSON.parse(text) as ReturnType<typeof encodeSnapshot>, ids);
      expect([s.tick, s.phase, s.countdown]).toEqual([tick, m.phase, m.countdown]);
      applySnapshot(copy, s);
      expect(copy.time).toBeCloseTo(m.game.time, 6);
      copy.tanks.forEach((t, i) => {
        const real = m.game.tanks[i];
        if (!real) throw new Error("tank missing");
        expect(Math.hypot(t.x - real.x, t.y - real.y)).toBeLessThan(0.02);
        expect(t.a).toBeCloseTo(real.a, 2);
        expect([t.id, t.alive, t.lives, t.spin, t.moving, t.kills, t.item]).toEqual([
          real.id,
          real.alive,
          real.lives,
          real.spin,
          real.moving,
          real.kills,
          real.item,
        ]);
      });
      hurt ||= copy.tanks.some((t) => t.alive && t.lives === 2 && t.buffs.safe > 0);
      copy.bullets.forEach((b, i) => {
        const real = m.game.bullets[i];
        expect([b.id, b.owner]).toEqual([real?.id, real?.owner]);
        expect(b.vx).toBeCloseTo(real?.vx ?? NaN, 0);
        expect(Math.abs(b.age - (real?.age ?? NaN))).toBeLessThan(DT);
        seen++;
      });
      expect(copy.maze).toEqual(m.game.maze);
      expect(copy.pickups.map((p) => p.type)).toEqual(m.game.pickups.map((p) => p.type));
      expect(copy.mines).toHaveLength(m.game.mines.length);
      expect(copy.missiles).toHaveLength(m.game.missiles.length);
    }
    expect(seen).toBeGreaterThan(50);
    expect(hurt).toBe(true);
    expect(m.game.maze.bricks.some((n) => n === 0 || n === 1)).toBe(true);
    expect(largest).toBeLessThan(2500);
  });

  test("the maze arrives unchanged", () => {
    const { maze } = createMatch(CONFIG, 3, 9).game;
    expect(decodeMaze(encodeMaze(maze), ARENA.cols)).toEqual(maze);
    // Whoever comes back in the middle of a round gets the walls as they are by then.
    const [cracked = 0, broken = 0] = maze.bricks.flatMap((n, i) => (n > 0 ? [i] : []));
    damageWall(maze, cracked, 1);
    damageWall(maze, broken, 0);
    expect(decodeMaze(encodeMaze(maze), ARENA.cols)).toEqual(maze);
  });
});

test("every effect and item of a tank survives the trip", () => {
  const m = createMatch(CONFIG, 3, 4);
  const [first, second, third] = m.game.tanks;
  if (!first || !second || !third) throw new Error("three tanks expected");
  BUFF_IDS.forEach((id, i) => (first.buffs[id] = (i + 1) * 30 * DT));
  second.item = { type: "missile", count: 1 };
  third.alive = false;
  third.ghost = true;
  m.game.pickups = [{ id: 1, x: 40, y: 40, type: "mine", age: -1, taken: false }];
  const ids = m.game.tanks.map((t) => t.id);
  const { tanks, pickups } = decodeSnapshot(encodeSnapshot(m, 1, [], []), ids);
  BUFF_IDS.forEach((id, i) => {
    expect(tanks[0]?.buffs[id]).toBeCloseTo((i + 1) * 30 * DT, 6);
  });
  expect(tanks[1]).toMatchObject({ item: second.item, buffs: noBuffs() });
  expect(tanks[2]).toMatchObject({ item: null, buffs: noBuffs(), alive: false, ghost: true });
  expect(pickups).toEqual(m.game.pickups);
});

describe("room options", () => {
  test("settings keep only allowed values", () => {
    expect(parseRoomSettings({ control: "free", seats: 4, target: 99, x: 1 })).toEqual({
      ...DEFAULT_ROOM,
      control: "free",
      seats: 4,
    });
    expect(parseRoomSettings({ mode: "ctf", seats: 6, bots: false, target: 5 })).toMatchObject({
      ...{ mode: "ctf", seats: 4, bots: true, target: 1 },
    });
    expect(parseRoomSettings({ mode: "teams", seats: 6, bots: false })).toEqual({
      ...DEFAULT_ROOM,
      ...{ mode: "teams", seats: 4, bots: true },
    });
    for (const bad of [null, undefined, 7, "x", []])
      expect(parseRoomSettings(bad)).toEqual(DEFAULT_ROOM);
  });

  test("room codes are forgiving about case and spaces only", () => {
    expect(parseRoomCode(" ab cd ")).toBe("ABCD");
    for (const bad of ["", "ABC", "ABCDE", "AB1D", "ABCO"]) expect(parseRoomCode(bad)).toBeNull();
  });

  test("names are trimmed, shortened and stripped of invisible characters", () => {
    expect(parseName("  Thái \n  Việt ")).toBe("Thái Việt");
    expect(parseName("a\u202eb\u0000c")).toBe("abc");
    expect(parseName("😀".repeat(40))).toBe("😀".repeat(16));
    for (const bad of [undefined, 5, "", "  ", "\u200b"]) expect(parseName(bad)).toBeNull();
  });
});

test("the Vietnamese day begins at 17:00 UTC", () => {
  expect(vietnamDay(new Date("2026-12-23T16:59:59Z"))).toBe("2026-12-23");
  expect(vietnamDay(new Date("2026-12-23T17:00:00Z"))).toBe("2026-12-24");
  expect(["2026-12-23", "2026-12-24", "2026-12-25"].map((d) => dailyConfig(d).map).sort()).toEqual([
    "maze",
    "mixed",
    "open",
  ]);
});

test("looks: unknown items become plain ones, and every item can be earned", () => {
  expect(parseLook({ pattern: "star", track: "toString", boom: 7 })).toEqual({
    ...PLAIN_LOOK,
    pattern: "star",
  });
  for (const bad of [null, undefined, "x", []]) expect(parseLook(bad)).toEqual(PLAIN_LOOK);
  const nothing = { matches: 0, wins: 0, kills: 0, days: 0 };
  expect(mayWear(PLAIN_LOOK, nothing)).toBe(true);
  const all = { matches: 999, wins: 999, kills: 999, days: 999 };
  for (const slot of LOOK_SLOTS)
    for (const item of Object.keys(LOOKS[slot])) {
      const look = parseLook({ [slot]: item });
      expect(look[slot]).toBe(item);
      expect(mayWear(look, all)).toBe(true);
      expect(mayWear(look, nothing)).toBe(item === "plain" || slot === "model");
    }
});
