import {
  buildWalls,
  damageWall,
  edgeOf,
  createMatch,
  nextRandom,
  nextRound,
  stepMatch,
  withBots,
  type ControlMode,
  type GameConfig,
  type MatchEvent,
  type TankInput,
} from "@tank/core";
import {
  encodeMaze,
  encodeSnapshot,
  parseInput,
  SNAPSHOT_EVERY,
  type InputWire,
  type RoundInit,
  type TimedInput,
} from "@tank/protocol";
import { expect, test } from "vitest";
import { ServerClock } from "./clock.ts";
import { OnlineSession } from "./online-session.ts";

const MS = 1000 / 60;
const IDLE: TankInput = { move: false, fire: false, item: false };

/** A server and a client in one process with `delay` ms on the way in each direction. */
class World {
  tick = 0;
  now = 0;
  session: OnlineSession | null = null;
  readonly match;
  readonly events: MatchEvent[] = [];
  /** Pose of the own tank on the server, per tick. */
  readonly truth: { x: number; y: number; a: number }[] = [];
  readonly shown: { tick: number; x: number; y: number; a: number }[] = [];
  private readonly delay: number;
  private readonly wire: { at: number; deliver: () => void }[] = [];
  private queue: TimedInput[] = [];
  private held = IDLE;
  private ack = 0;
  private lastSeq = 0;
  private pending: [number, MatchEvent][] = [];
  private wait = 0;

  constructor(delay: number, config: Partial<GameConfig> = {}, target = 0) {
    this.delay = delay;
    this.match = createMatch(
      {
        ...{
          mode: "ffa",
          rules: "arcade",
          control: "spin",
          map: "mixed",
          difficulty: "hard",
          items: true,
          bots: 0,
        },
        ...{ humans: ["p1", "p2"].map((id) => ({ id, name: id, color: "red" })) },
        ...config,
      },
      target,
      21,
    );
  }

  private post(deliver: () => void): void {
    this.wire.push({ at: this.now + this.delay, deliver });
  }

  private serve(): void {
    this.tick++;
    const next = this.queue[0];
    if (next && next.tick <= this.tick) {
      this.queue.shift();
      this.held = next.input;
      this.ack = next.seq;
    }
    const { match } = this;
    if (match.phase === "over") {
      if (++this.wait < 60 || match.champion !== null) {
        this.publish();
        return;
      }
      this.wait = 0;
      nextRound(match);
    }
    const events = stepMatch(match, withBots(match.game, { p1: this.held }));
    if (events.some((e) => e.type === "roundStarted")) {
      const round = this.round();
      this.post(() => {
        if (this.session) this.session.receiveRound(round);
        else this.open(round);
      });
    }
    this.pending.push(...events.map((e): [number, MatchEvent] => [this.tick, e]));
    this.publish(this.match.phase === "over");
  }

  private open(round: RoundInit): void {
    this.session = new OnlineSession("p1", round, (input: InputWire) => {
      this.post(() => {
        const parsed = parseInput(input);
        if (!parsed) throw new Error("bad input");
        if (parsed.seq <= this.lastSeq) return; // like the real server
        this.lastSeq = parsed.seq;
        this.queue.push(parsed);
      });
    });
  }

  /** The player reloads the page: everything the client knew is gone. */
  reload(): void {
    this.queue = [];
    this.held = IDLE;
    this.open({ ...this.round(), resumed: true, seq: this.lastSeq });
  }

  round(): RoundInit {
    const { game, round, wins, target } = this.match;
    return {
      ...{ tick: this.tick, resumed: false, seq: 0, round, target, wins: { ...wins } },
      ...{
        rules: game.config.rules,
        mode: game.config.mode ?? "ffa",
        looks: {},
        control: game.config.control,
        map: game.config.map,
        maze: encodeMaze(game.maze),
      },
      tanks: game.tanks.map(({ id, name, color, side, botId }) => ({
        id,
        name,
        color,
        side,
        botId,
      })),
    };
  }

  private publish(force = false): void {
    const own = this.match.game.tanks[0];
    if (own) this.truth[this.tick] = { x: own.x, y: own.y, a: own.a };
    if (!force && this.tick % SNAPSHOT_EVERY) return;
    const snapshot = encodeSnapshot(this.match, this.tick, [this.ack], this.pending);
    this.pending = [];
    this.post(() => this.session?.receiveSnapshot(snapshot, this.now));
  }

  run(seconds: number, input: () => TankInput): void {
    for (let i = 0; i < seconds * 60; i++) {
      this.now += MS;
      this.serve();
      while ((this.wire[0]?.at ?? Infinity) <= this.now) this.wire.shift()?.deliver();
      const { session } = this;
      if (!session) continue;
      session.clock.observeRtt(this.delay * 2);
      this.events.push(...session.advance(this.now, MS / 1000, input));
      const own = session.state.tanks[0];
      if (own?.alive) {
        const tick = session.clock.tick(this.now) + (this.delay * 2) / MS + 2;
        this.shown.push({ tick, x: own.x, y: own.y, a: own.a });
      }
    }
  }
}

/** Presses and releases the buttons at random moments. */
function masher(control: ControlMode): () => TankInput {
  const rng = { rng: 9 };
  let held = IDLE;
  return () => {
    if (nextRandom(rng) < 0.05)
      held = {
        ...{ move: nextRandom(rng) < 0.6, fire: nextRandom(rng) < 0.3, item: false },
        ...(control === "free" ? { angle: (nextRandom(rng) * 2 - 1) * Math.PI } : {}),
      };
    return held;
  };
}

test.each([
  ["spin", 20],
  ["spin", 90],
  ["spinrev", 60],
  ["free", 60],
] as const)(
  "%s: the own tank is shown where the server will put it (%i ms away)",
  (control, delay) => {
    const w = new World(delay, { control });
    w.run(12, masher(control));
    expect(w.shown.length).toBeGreaterThan(300);
    let far = 0;
    for (const s of w.shown) {
      const real = w.truth[Math.round(s.tick)];
      if (real && Math.hypot(real.x - s.x, real.y - s.y) > 3) far++;
    }
    expect(far / w.shown.length).toBeLessThan(0.02);
    const moved = w.truth.at(-1);
    expect(Math.hypot((moved?.x ?? 0) - (w.truth[200]?.x ?? 0))).toBeGreaterThan(0);
  },
);

test.each([0, 9])("driving on through a wall that falls is smooth (speed buff: %i s)", (speed) => {
  const w = new World(50, { control: "free", items: false });
  const { game } = w.match;
  const { maze } = game;
  for (const grid of [maze.hw, maze.vw]) for (const row of grid) row.fill(false);
  (maze.vw[3] as boolean[])[3] = true;
  maze.walls = buildWalls(maze.hw, maze.vw);
  const [edge = 0] = maze.walls.map(edgeOf);
  maze.bricks[edge] = 1;
  const [me, other] = game.tanks;
  if (!me || !other) throw new Error("two tanks expected");
  Object.assign(me, { x: 200, y: 280, a: 0 });
  Object.assign(other, { x: 700, y: 440 });
  const go = () => ({ ...IDLE, move: true, angle: 0 });
  w.run(4, go);
  me.buffs.speed = speed;
  w.run(0.5, go);
  expect(me.x).toBeLessThan(240);
  damageWall(maze, edge, 0);
  w.shown.length = 0;
  w.run(1, go);
  expect(me.x).toBeGreaterThan(300);
  const steps = w.shown.slice(1).map((s, i) => s.x - (w.shown[i]?.x ?? 0));
  expect(Math.max(...steps)).toBeLessThan(8);
  expect(Math.max(...w.shown.map((s) => Math.abs(s.y - 280)))).toBeLessThan(1);
});

test("with flags: whoever is destroyed is back at the start, without sliding there", () => {
  const w = new World(50, { mode: "ctf", bots: 2 });
  w.run(4, () => IDLE);
  const me = w.match.game.tanks[0];
  if (!me || !w.session) throw new Error("not running");
  const start = { x: me.x, y: me.y };
  const wreck = { x: 440, y: 280 };
  Object.assign(me, { ...wreck, alive: false, lives: 0 });
  w.run(1, () => IDLE);
  expect(w.session.humansDown).toBe(true);
  expect(w.session.state.ctf?.respawns).toMatchObject([{ id: "p1" }]);
  w.shown.length = 0;
  w.run(3.5, () => IDLE);
  expect(w.session.humansDown).toBe(false);
  expect(w.shown.length).toBeGreaterThan(10);
  for (const s of w.shown) expect(Math.hypot(s.x - start.x, s.y - start.y)).toBeLessThan(20);
  expect(w.session.previous.get("p1")).toBeUndefined();
  expect(w.session.state.endAt).toBeNull();
});

test("after a reload the buttons work at once", () => {
  const w = new World(40);
  w.run(8, masher("spin"));
  w.reload();
  const real = w.match.game.tanks[0];
  w.run(0.5, () => ({ ...IDLE, move: true }));
  expect(real?.moving).toBe(true);
  expect(w.session?.state.tanks[0]?.moving).toBe(true);
});

test("pressing the item button locks the gun on screen at once and never jumps back", () => {
  const w = new World(80);
  w.run(4, () => IDLE);
  const real = w.match.game.tanks[0];
  const own = () => w.session?.state.tanks[0]?.a ?? NaN;
  if (!real) throw new Error("no tank");
  real.item = { type: "lock", count: 1 };
  w.run(0.5, () => IDLE);
  const item = { ...IDLE, item: true };
  w.run(2 / 60, () => item);
  const locked = own();
  for (let i = 0; i < 60; i++) {
    w.run(1 / 60, () => (i < 5 ? item : IDLE));
    expect(Math.abs(own() - locked)).toBeLessThan(0.12);
  }
  expect(real.item).toBeNull();
  w.run(2, () => IDLE);
  expect(Math.abs(own() - locked)).toBeGreaterThan(1);
});

test("a ghost is shown where the server has it, and its box arrives", () => {
  const w = new World(60, { bots: 3, ghosts: true });
  w.run(4, () => IDLE);
  const real = w.match.game.tanks[0];
  if (!real) throw new Error("no tank");
  real.lives = 1;
  w.match.game.mines.push({ id: 999, x: real.x, y: real.y, owner: "p2", age: 2, dead: false });
  for (const t of w.match.game.tanks) t.buffs.shield = t === real ? 0 : 99;
  w.run(0.5, () => IDLE);
  const own = w.session?.state.tanks[0];
  expect([own?.alive, own?.ghost]).toEqual([false, true]);
  let far = 0;
  const mash = masher("spin");
  for (let i = 0; i < 300 && w.match.phase === "play"; i++) {
    w.run(1 / 60, mash);
    const tick = (w.session?.clock.tick(w.now) ?? 0) + 120 / MS + 2;
    const at = w.truth[Math.round(tick) - 0];
    if (at && own && Math.hypot(at.x - own.x, at.y - own.y) > 8) far++;
  }
  expect(far).toBeLessThan(10);

  real.cooldown = 0;
  w.match.game.pickups = [];
  Object.assign(real, { x: 40, y: 40 });
  w.match.game.tanks.forEach((t, i) => i && Object.assign(t, { x: 480 + 60 * i, y: 440 }));
  w.run(0.3, () => IDLE);
  w.events.length = 0;
  w.run(0.5, () => ({ ...IDLE, item: true }));
  expect(w.events.filter((e) => e.type === "pickupSpawned").length).toBeGreaterThan(0);
  expect(real.cooldown).toBeGreaterThan(10);
});

test("whole matches arrive complete: rounds, events, wins and the champion", () => {
  const w = new World(50, { bots: 5, humans: [{ id: "p1", name: "p1", color: "red" }] }, 2);
  const seen: string[] = [];
  let wins = {};
  for (let i = 0; i < 400 && w.session?.champion == null; i++) {
    w.run(1, masher("spin"));
    wins = { ...w.session?.match.wins };
  }
  for (const e of w.events) seen.push(e.type);
  const { champion, round } = w.match;
  expect(champion).not.toBeNull();
  expect(w.session?.champion).toBe(champion);
  expect(wins).toEqual(w.match.wins);
  expect(seen.filter((t) => t === "roundStarted")).toHaveLength(round);
  expect(seen.filter((t) => t === "roundOver")).toHaveLength(round);
  expect(seen.filter((t) => t === "countdown")).toHaveLength(3 * round);
  // Every round but its survivors ends in explosions, and each is seen once.
  const kills = seen.filter((t) => t === "tankKilled").length;
  expect(kills).toBeGreaterThanOrEqual(3 * round);
  expect(kills).toBeLessThanOrEqual(6 * round);
});

test("a page that was hidden for a while catches up without a storm of effects", () => {
  const w = new World(30, { bots: 5 });
  w.run(3, () => IDLE);
  const { session } = w;
  if (!session) throw new Error("no session");
  const advance = session.advance.bind(session);
  session.advance = () => [];
  w.run(20, () => IDLE);
  session.advance = advance;
  w.events.length = 0;
  w.run(0.1, () => IDLE);
  expect(w.events.filter((e) => e.type === "shoot").length).toBeLessThan(15);
  expect(session.match.round).toBe(w.match.round);
});

test("the clock follows the fastest packets and drifts gently", () => {
  const c = new ServerClock();
  for (let t = 0; t < 1000; t += 50) c.observe((t / 1000) * 60, t + 40 + (t % 3) * 30);
  expect(c.tick(1000)).toBeCloseTo(57.6, 0);
  // The route gets 60 ms slower: no jump, but the estimate gets there within a few seconds.
  let last = c.tick(1000);
  for (let t = 1000; t < 6000; t += 50) {
    c.observe((t / 1000) * 60, t + 100);
    const next = c.tick(t + 100);
    expect(next).toBeGreaterThanOrEqual(last);
    last = next;
  }
  expect(last).toBeCloseTo((5950 / 1000) * 60, 0);
});
