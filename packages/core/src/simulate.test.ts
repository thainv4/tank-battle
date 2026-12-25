import { describe, expect, test } from "vitest";
import { withBots } from "./bot.ts";
import { ARENA, CENTER, DT, ROUND } from "./data/arena.ts";
import { BUFF_IDS, LOCK_TIME, POWERUPS, SCATTER } from "./data/powerups.ts";
import { RULES } from "./data/rules.ts";
import { BULLET, GHOST, MINE, TANK } from "./data/tank.ts";
import { nextRandom } from "./rng.ts";
import { createGame, forfeitTank, hashState, predictTank, step } from "./simulate.ts";
import type {
  ControlMode,
  GameConfig,
  GameEvent,
  GameState,
  Inputs,
  Tank,
  TankInput,
} from "./types.ts";

const config = (over: Partial<GameConfig> = {}): GameConfig => ({
  rules: "classic",
  control: "spin",
  map: "mixed",
  difficulty: "normal",
  items: false,
  bots: 0,
  humans: [
    { id: "p1", name: "A", color: "#fff" },
    { id: "p2", name: "B", color: "#000" },
  ],
  ...over,
});
const press = (over: Partial<TankInput>): TankInput => ({
  move: false,
  fire: false,
  item: false,
  ...over,
});
/** Two humans facing each other in an empty arena. */
function duel(over: Partial<GameConfig> = {}): { s: GameState; a: Tank; b: Tank } {
  const s = createGame(config(over), 1);
  s.maze.walls = [];
  const [a, b] = s.tanks as [Tank, Tank];
  Object.assign(a, { x: 200, y: 280, a: 0, spin: 1 });
  Object.assign(b, { x: 400, y: 280, a: Math.PI, spin: 1 });
  return { s, a, b };
}
function run(s: GameState, steps: number, inputs: Inputs = {}): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < steps; i++) out.push(...step(s, inputs));
  return out;
}

describe("determinism", () => {
  test.each<ControlMode>(["spin", "spinrev", "free"])(
    "%s: same seed and input, same hash",
    (control) => {
      const play = () => {
        const s = createGame(
          config({ rules: "arcade", control, items: true, bots: 6, ghosts: true }),
          77,
        );
        const keys = { rng: 5 };
        const inputs: Record<string, TankInput> = {};
        for (let i = 0; i < 3000 && s.phase === "play"; i++) {
          if (i % 20 === 0)
            inputs.p1 = press({
              move: nextRandom(keys) < 0.5,
              fire: nextRandom(keys) < 0.5,
              item: nextRandom(keys) < 0.5,
              angle: nextRandom(keys) * 6,
            });
          step(s, withBots(s, inputs));
        }
        return s;
      };
      expect(hashState(play())).toBe(hashState(play()));
    },
  );

  test("a state restored from JSON continues identically", () => {
    const s = createGame(config({ rules: "arcade", items: true, bots: 6 }), 4);
    run(s, 400, withBots(s));
    const copy = JSON.parse(JSON.stringify(s)) as GameState;
    run(s, 600, withBots(s));
    run(copy, 600, withBots(copy));
    expect(hashState(copy)).toBe(hashState(s));
  });
});

describe("controls", () => {
  test("spin: rotates when idle, drives straight while holding move", () => {
    const { s, a } = duel();
    run(s, 60);
    expect(a.a).toBeCloseTo(TANK.spinRate, 6);
    const angle = a.a;
    const { x, y } = a;
    run(s, 30, { p1: press({ move: true }) });
    expect(a.a).toBe(angle);
    expect(Math.hypot(a.x - x, a.y - y)).toBeCloseTo(TANK.speed / 2, 6);
  });

  test("spinrev: rotation flips after each drive", () => {
    const { s, a } = duel({ control: "spinrev" });
    run(s, 5, { p1: press({ move: true }) });
    run(s, 1);
    expect(a.spin).toBe(-1);
  });

  test("free: turns towards the wanted angle, then drives", () => {
    const { s, a } = duel({ control: "free" });
    run(s, 90, { p1: press({ move: true, angle: -Math.PI / 2 }) });
    expect(a.a).toBeCloseTo(-Math.PI / 2, 6);
    expect(a.y).toBeLessThan(280);
  });
});

describe("inputs", () => {
  test("a tank without an entry idles, bots included", () => {
    const s = createGame(config({ humans: [], bots: 3 }), 2);
    const before = s.tanks.map((t) => [t.x, t.y]);
    run(s, 120);
    expect(s.tanks.map((t) => [t.x, t.y])).toEqual(before);
    expect(s.bullets).toHaveLength(0);
  });

  test("a controller is asked at its tank's turn and sees earlier tanks already moved", () => {
    const { s, a } = duel();
    const seen: number[] = [];
    step(s, {
      p1: press({ move: true }),
      p2: (state, id) => {
        expect(id).toBe("p2");
        seen.push(state.tanks[0]?.x ?? NaN);
        return press({});
      },
    });
    expect(seen).toEqual([a.x]);
    expect(a.x).not.toBe(200);
  });
});

describe("untrusted input", () => {
  test.each([NaN, Infinity, -Infinity, 1e300, 1e9, "abc", {}, null])(
    "a bad angle (%s) neither hangs nor corrupts the tank",
    (angle) => {
      const { s, a } = duel({ control: "free" });
      run(s, 30, { p1: press({ move: true, angle: angle as number }) });
      expect([a.x, a.y, a.a].every(Number.isFinite)).toBe(true);
    },
  );

  test("flags that are not booleans are ignored and never stored", () => {
    const { s, a } = duel();
    run(s, 2, { p1: { move: "yes", fire: 1, item: {} } as unknown as TankInput });
    expect([a.moving, a.itemHeld, s.bullets.length]).toEqual([false, false, 0]);
  });

  test("duplicate tank ids are rejected", () => {
    const twin = { id: "claude", name: "X", color: "#fff" };
    expect(() => createGame(config({ humans: [twin], bots: 6 }), 1)).toThrow(/duplicate/);
  });
});

describe("weapons", () => {
  test("one hit kills, scores, and the round closes after the delay", () => {
    const { s, b } = duel();
    const events = run(s, 1, { p1: press({ fire: true }) });
    expect(events[0]?.type).toBe("shoot");
    const rest = run(s, 200);
    expect(rest.find((e) => e.type === "tankKilled")).toMatchObject({
      tank: "p2",
      by: "p1",
      cause: "bullet",
    });
    expect(b.alive).toBe(false);
    expect(s.tanks[0]?.kills).toBe(1);
    expect(rest.at(-1)).toEqual({ type: "roundOver", outcome: "win", winner: "p1" });
    expect(step(s)).toEqual([]);
  });

  test("cooldown and bullet limit; rapid fire raises both", () => {
    const shots = (rapid: number) => {
      const { s, a, b } = duel({ control: "free" });
      b.y = 500;
      a.buffs.rapid = rapid;
      const n = run(s, 60, { p1: press({ fire: true }) }).filter((e) => e.type === "shoot").length;
      return n;
    };
    expect(shots(0)).toBe(Math.ceil(1 / BULLET.cooldown));
    expect(shots(7)).toBeGreaterThan(5);
  });

  test.each([
    [0, BULLET.maxAlive],
    [7, BULLET.rapidMaxAlive],
  ])("bullets in flight are capped (rapid %d: %d)", (rapid, cap) => {
    const { s, a, b } = duel({ control: "free" });
    b.y = 500;
    a.buffs.rapid = rapid;
    let most = 0;
    for (let i = 0; i < 60; i++) {
      // Every third step: bullets any closer together would cancel each other out.
      a.cooldown = i % 3 ? 1 : 0;
      step(s, { p1: press({ fire: true }) });
      most = Math.max(most, s.bullets.length);
    }
    expect(most).toBe(cap);
  });

  test("mutual kill is a draw", () => {
    const { s } = duel({ control: "free" });
    const events = run(s, 200, { p1: press({ fire: true }), p2: press({ fire: true }) });
    const clash = events.filter((e) => e.type === "bulletClash");
    expect(clash.length).toBeGreaterThan(0);

    const d = duel({ control: "free" });
    d.s.mines.push({ id: 9, x: 300, y: 280, owner: "p1", age: 2, dead: false });
    d.a.x = 285;
    d.b.x = 315;
    expect(run(d.s, 200).at(-1)).toEqual({ type: "roundOver", outcome: "draw", winner: null });
  });

  test("shield absorbs exactly one hit", () => {
    const { s, a, b } = duel({ control: "free" });
    b.buffs.shield = 8;
    const events = run(s, 120, { p1: press({ fire: true }) });
    const types = events.map((e) => e.type);
    expect(types.filter((t) => t === "shieldBlocked")).toHaveLength(1);
    expect(types.indexOf("shieldBlocked")).toBeLessThan(types.indexOf("tankKilled"));
    expect(a.kills).toBe(1);
  });

  test("a shield stops a whole scatter shot, at any distance", () => {
    for (const gap of [40, 60, 80, 100, 120])
      for (let aim = -0.1; aim <= 0.1; aim += 0.02) {
        const { s, a, b } = duel({ control: "free" });
        Object.assign(a, { a: aim });
        b.x = a.x + gap;
        a.buffs.scatter = 6;
        b.buffs.shield = 8;
        run(s, 1, { p1: press({ fire: true }) });
        const types = run(s, 60).map((e) => e.type);
        expect(types).toContain("shieldBlocked");
        expect(b.alive).toBe(true);
      }
  });

  test("mines arm after a second and chain", () => {
    const { s, a, b } = duel({ control: "free" });
    a.item = { type: "mine", count: 2 };
    run(s, 1, { p1: press({ item: true }) });
    run(s, 10, { p1: press({ item: true }) });
    expect(s.mines).toHaveLength(1);
    run(s, 1);
    a.x += 40;
    run(s, 1, { p1: press({ item: true }) });
    expect(s.mines).toHaveLength(2);
    expect(a.item).toBeNull();
    a.x = 700;
    run(s, Math.ceil(MINE.armTime * 60) + 1);
    b.x = 200;
    const types = step(s).map((e) => e.type);
    expect(types.filter((t) => t === "mineExploded")).toHaveLength(2);
    expect(b.alive).toBe(false);
    expect(s.mines).toHaveLength(0);
  });

  test("a missile homes in on a target that is off-axis", () => {
    const { s, a, b } = duel({ control: "free" });
    b.y = 380;
    a.item = { type: "missile", count: 1 };
    const events = run(s, 180, { p1: press({ item: true }) });
    expect(events.find((e) => e.type === "tankKilled")).toMatchObject({ cause: "missile" });
  });
});

describe("aiming", () => {
  const aim = press({ fire: true });
  const shots = (events: GameEvent[]) => events.filter((e) => e.type === "shoot").length;

  test.each<ControlMode>(["spin", "spinrev"])("%s: holding fire halves the rotation", (control) => {
    const { s, a } = duel({ rules: "arcade", control });
    run(s, 60, { p1: aim });
    expect(a.a).toBeCloseTo(TANK.spinRate / 2, 6);
    run(s, 30);
    expect(a.a).toBeCloseTo(TANK.spinRate, 6);
  });

  test("free: holding fire halves the turning", () => {
    const { s, a } = duel({ rules: "arcade", control: "free" });
    run(s, 30, { p1: { ...aim, angle: 3 } });
    expect(a.a).toBeCloseTo(TANK.turnRate / 4, 6);
  });

  test("nothing leaves the gun until the button is let go, then exactly one shot", () => {
    const { s, a } = duel({ rules: "arcade" });
    expect(shots(run(s, 90, { p1: aim }))).toBe(0);
    expect(shots(step(s))).toBe(1);
    const [bullet] = s.bullets;
    expect(Math.atan2(bullet?.vy ?? 0, bullet?.vx ?? 0)).toBeCloseTo(a.a, 6);
    expect(shots(run(s, 60))).toBe(0);
  });

  test("a tap of one step shoots, but not while the gun reloads", () => {
    const { s } = duel({ rules: "arcade" });
    const tap = () => shots([...step(s, { p1: aim }), ...step(s)]);
    expect([tap(), tap()]).toEqual([1, 0]);
    run(s, Math.ceil(BULLET.cooldown / DT));
    expect(tap()).toBe(1);
  });

  test("a tank destroyed while aiming does not shoot when it is back", () => {
    const { s, a } = duel({ rules: "arcade" });
    a.lives = 1;
    step(s, { p1: aim });
    s.mines.push({ id: 900, x: a.x, y: a.y, owner: "p2", age: 2, dead: false });
    step(s, { p1: aim });
    expect([a.alive, a.aiming]).toEqual([false, false]);
    Object.assign(a, { alive: true, lives: 3 });
    expect(shots(step(s))).toBe(0);
  });

  test("the classic rules shoot at once and turn as ever", () => {
    const { s, a } = duel();
    expect(shots(step(s, { p1: aim }))).toBe(1);
    run(s, 59, { p1: aim });
    expect(a.a).toBeCloseTo(TANK.spinRate, 6);
  });

  test.each<ControlMode>(["spin", "free"])("%s: bots shoot under these rules too", (control) => {
    const s = createGame(config({ rules: "arcade", control, humans: [], bots: 6 }), 3);
    let n = 0;
    for (let i = 0; i < 1200; i++) n += shots(step(s, withBots(s)));
    expect(n).toBeGreaterThan(5);
  });
});

describe("power-ups", () => {
  test.each(POWERUPS)("$id has its effect when picked up", (def) => {
    const { s, a, b } = duel({ rules: "arcade", items: true });
    s.pickups = [];
    a.lives = 2;
    s.pickups.push({ id: 99, x: a.x, y: a.y, type: def.id, age: 0, taken: false });
    expect(step(s).some((e) => e.type === "pickupTaken")).toBe(true);
    if (def.kind === "heal") expect(a.lives).toBe(3);
    else if (def.kind === "item") expect(a.item).toEqual({ type: def.id, count: def.count });
    else {
      const [hit, spared] = def.on === "foes" ? [b, a] : [a, b];
      expect(hit.buffs[def.id]).toBe(def.duration);
      expect(spared.buffs[def.id]).toBe(0);
      run(s, Math.ceil(def.duration / DT) + 1);
      expect(hit.buffs[def.id]).toBeLessThanOrEqual(0);
    }
  });

  test("scatter fires a fan of three that does not cancel itself out", () => {
    const { s, a, b } = duel();
    a.buffs.scatter = 6;
    b.y = 500;
    step(s, { p1: press({ fire: true }) });
    run(s, 20);
    const angles = s.bullets.map((o) => Math.atan2(o.vy, o.vx) - a.a + 20 * DT * TANK.spinRate);
    expect(angles).toHaveLength(3);
    expect(angles[0]).toBeCloseTo(-SCATTER.angle, 6);
    expect(angles[2]).toBeCloseTo(SCATTER.angle, 6);
  });

  test("reverse and spinner change the rotation, a locked gun stands still but still drives", () => {
    const turned = (buff: "reverse" | "spinner" | "locked", steps = 30) => {
      const { s, a } = duel();
      a.buffs[buff] = 5;
      run(s, steps);
      return a.a / (steps * DT * TANK.spinRate);
    };
    expect(turned("reverse")).toBeCloseTo(-1, 6);
    expect(turned("spinner")).toBeCloseTo(2, 6);
    expect(turned("locked")).toBe(0);
    const { s, a } = duel();
    a.item = { type: "lock", count: 2 };
    const events = run(s, 30, { p1: press({ item: true, move: true }) });
    expect(events.map((e) => e.type)).toEqual(["gunLocked"]);
    expect([a.item.count, a.a]).toEqual([1, 0]);
    expect(a.x).toBeGreaterThan(200);
    run(s, LOCK_TIME / DT);
    expect(a.a).toBeGreaterThan(0);
  });

  test("boxes only hold what the rules and the controls allow", () => {
    const seen = (over: Partial<GameConfig>) => {
      const ids = new Set<string>();
      for (let seed = 0; seed < 60; seed++) {
        const s = createGame(config({ items: true, ...over }), seed);
        run(s, 300);
        for (const p of s.pickups) ids.add(p.type);
      }
      return [...ids].sort();
    };
    expect(seen({ rules: "arcade" })).toEqual(POWERUPS.map((p) => p.id).sort());
    const five = ["mine", "missile", "rapid", "shield", "speed"];
    expect(seen({ rules: "classic" })).toEqual(five);
    expect(seen({ rules: "arcade", control: "free" })).toEqual(
      [...five, "scatter", "heart"].sort(),
    );
  });

  test("predicting a tank moves it exactly as the game does, whatever is active", () => {
    for (const [control, buff, ghost] of [
      ...BUFF_IDS.map((id) => ["spin", id, false] as const),
      ...(["spinrev", "free"] as const).map((c) => [c, "speed", false] as const),
      ...(["spin", "spinrev", "free"] as const).map((c) => [c, "speed", true] as const),
    ]) {
      const { s, a, b } = duel({ control, rules: "arcade" });
      a.lives = b.lives = 99;
      s.tanks.push({ ...structuredClone(b), id: "p3", side: "p3", y: 500 }); // keeps the round open
      if (ghost) Object.assign(a, { alive: false, ghost: true });
      a.item = { type: "lock", count: 1 };
      a.buffs[buff] = 0.5;
      const twin = structuredClone(a);
      for (let i = 0; i < 200; i++) {
        const input = press({
          ...{ move: i % 50 > 35, fire: i % 30 > 20 },
          ...{ item: i > 60 && i < 70, angle: i / 40 },
        });
        step(s, { p1: input });
        predictTank(twin, input, s.config, s.maze.walls);
        expect([twin.x, twin.y, twin.a, twin.item]).toEqual([a.x, a.y, a.a, a.item]);
      }
    }
  });
});

describe("ghosts", () => {
  /** A ghost in the corner, its victor in the middle and a third tank to keep the round open. */
  function haunted(over: Partial<GameConfig> = {}) {
    const s = createGame(
      config({ rules: "arcade", items: true, ghosts: true, bots: 1, ...over }),
      1,
    );
    s.pickups = [];
    s.spawnTimer = 999;
    const [ghost, a, b] = s.tanks as [Tank, Tank, Tank];
    Object.assign(ghost, { x: 200, y: 200, a: 0, lives: 1 });
    Object.assign(a, { x: 600, y: 440 });
    Object.assign(b, { x: 680, y: 440 });
    s.mines.push({ id: 900, x: 200, y: 200, owner: "p2", age: 2, dead: false });
    run(s, 1);
    expect([ghost.alive, ghost.ghost]).toEqual([false, true]);
    return { s, ghost, a };
  }
  const drop = press({ item: true });

  test("fly through walls but stay in the arena, and nothing hits them", () => {
    const { s, ghost } = haunted();
    ghost.a = 0;
    s.bullets.push({ id: 901, x: 230, y: 200, vx: -300, vy: 0, owner: "p2", age: 1, dead: false });
    const events = run(s, 8 / DT, { p1: press({ move: true }) });
    expect(ghost.x).toBe(ARENA.width - TANK.radius);
    expect(ghost.y).toBeCloseTo(200, 6);
    expect(events.filter((e) => e.type === "tankKilled")).toEqual([]);
  });

  test("drop a box that can be taken after a moment, then have to wait", () => {
    const { s, ghost, a } = haunted();
    expect(run(s, 1, { p1: drop })).toEqual([{ type: "dropRefused", tank: "p1" }]);
    run(s, GHOST.firstDrop / DT);
    expect(run(s, 1, { p1: drop }).map((e) => e.type)).toEqual(["pickupSpawned"]);
    const [box] = s.pickups;
    if (!box) throw new Error("no box");
    Object.assign(a, { x: box.x, y: box.y });
    expect(run(s, GHOST.boxDelay / DT - 3).map((e) => e.type)).toEqual([]);
    expect(run(s, 5).map((e) => e.type)).toEqual(["pickupTaken"]);
    expect(ghost.cooldown).toBeGreaterThan(GHOST.cooldown - 3);
  });

  test("may not drop next to a tank, on doomed ground or on another box", () => {
    const { s, ghost, a } = haunted();
    ghost.cooldown = 0;
    const tryAt = (x: number, y: number) => {
      Object.assign(ghost, { x, y });
      step(s);
      return step(s, { p1: drop })[0]?.type;
    };
    expect(tryAt(a.x - 100, a.y)).toBe("dropRefused");
    s.pickups.push({ id: 902, x: 200, y: 200, type: "mine", age: 0, taken: false });
    expect(tryAt(200, 200)).toBe("dropRefused");
    s.time = 28;
    expect(tryAt(40, 40)).toBe("dropRefused");
    expect(tryAt(280, 200)).toBe("pickupSpawned");
  });

  test("only people who were hit become one, and only where ghosts are on", () => {
    const dead = (over: Partial<GameConfig>, botsToo = false) => {
      const s = createGame(config({ rules: "arcade", items: true, bots: 1, ...over }), 1);
      for (const t of s.tanks)
        if (botsToo || t.botId === null) {
          t.lives = 1;
          s.mines.push({ id: ++s.nextId, x: t.x, y: t.y, owner: "p2", age: 2, dead: false });
        }
      run(s, 1);
      return s.tanks.map((t) => t.ghost);
    };
    expect(dead({ ghosts: true }, true)).toEqual([true, true, false]);
    expect(dead({})).toEqual([false, false, false]);
    expect(dead({ ghosts: true, items: false })).toEqual([false, false, false]);
    const { s, ghost } = haunted();
    forfeitTank(s, "p1");
    expect(ghost.ghost).toBe(false);
  });
});

describe("arcade boxes", () => {
  const arcade = (seed: number) =>
    createGame(config({ rules: "arcade", items: true, bots: 4 }), seed);
  const cellOf = (o: { x: number; y: number }) =>
    `${Math.floor(o.x / ARENA.cell)},${Math.floor(o.y / ARENA.cell)}`;

  test("lie there from the start, each on a cell of its own, most of them in the middle", () => {
    let middle = 0;
    let all = 0;
    for (let seed = 0; seed < 300; seed++) {
      const s = arcade(seed);
      expect(s.pickups).toHaveLength(RULES.arcade.pickups.initial);
      const cells = [...s.pickups, ...s.tanks].map(cellOf);
      expect(new Set(cells).size).toBe(cells.length);
      for (const p of s.pickups) {
        const c = Math.floor(p.x / ARENA.cell) - CENTER.col;
        const r = Math.floor(p.y / ARENA.cell) - CENTER.row;
        all++;
        if (c >= 0 && c < CENTER.cols && r >= 0 && r < CENTER.rows) middle++;
      }
    }
    expect(middle / all).toBeGreaterThan(0.6);
  });

  test("keep coming up to the limit", () => {
    const s = arcade(1);
    run(s, 20 / DT);
    expect(s.pickups.length).toBe(RULES.arcade.pickups.maxOnField);
  });

  test("are not there when items are off", () => {
    const s = createGame(config({ rules: "arcade" }), 1);
    run(s, 600);
    expect(s.pickups).toEqual([]);
  });
});

test("the round times out when several tanks survive", () => {
  const { s } = duel();
  const events = run(s, Math.ceil((ROUND.timeLimit + ROUND.endDelay) / DT) + 2);
  expect(events).toEqual([{ type: "roundOver", outcome: "timeout", winner: null }]);
});
