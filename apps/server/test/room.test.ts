import type { Room as ClientRoom } from "@colyseus/sdk";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import { BOTS, PLAYER_COLORS, replayMatch, type MatchRecord } from "@tank/core";
import {
  C2S,
  decodeSnapshot,
  encodeInput,
  JOIN_ERROR,
  PLAIN_LOOK,
  PROTOCOL_VERSION,
  ROOM_NAME,
  S2C,
  type AccessClaims,
  type JoinOptions,
  type LobbyState,
  type MatchResult,
  type RoundInit,
  type SnapshotWire,
  type Welcome,
} from "@tank/protocol";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { createApp } from "../src/app.ts";
import { Background } from "../src/background.ts";
import type { BattleRoomView } from "../src/battle-room.ts";
import { KeyedLimiter } from "../src/rate-limit.ts";

const MAX_ROOMS = 4;
const records: MatchRecord[] = [];
const results: MatchResult[] = [];
const problems: string[] = [];
/** The token is the claims themselves; the real check has its own tests. */
const verify = (token: string) =>
  Promise.resolve(token.startsWith("{") ? (JSON.parse(token) as AccessClaims) : null);
const log = (message: string, error?: unknown) => void problems.push(`${message} ${String(error)}`);
const services = {
  background: new Background(log),
  trustProxy: true,
  maxRooms: MAX_ROOMS,
  // `joins` is replaced by single tests, hence the detour.
  joins: { take: (key: string, now: number) => joins.take(key, now) },
  get roomsPerAddress() {
    return roomsPerAddress;
  },
  verify,
  saveRecord: (_: string, record: MatchRecord) => Promise.resolve(void records.push(record)),
  report: (result: MatchResult) => Promise.resolve(void results.push(result)),
  log,
};

let joins = new KeyedLimiter(1000);
let roomsPerAddress = MAX_ROOMS + 1;
let server: ColyseusTestServer;
beforeAll(async () => {
  server = await boot(createApp(services));
});
afterAll(() => server.shutdown());
beforeEach(() => {
  records.length = results.length = problems.length = 0;
  joins = new KeyedLimiter(1000);
});
afterEach(async () => {
  await server.cleanup();
  expect(problems).toEqual([]);
});

/** A minimal client: remembers what it was told. */
class Player {
  readonly room: ClientRoom;
  you = "";
  lobby: LobbyState | null = null;
  rounds: RoundInit[] = [];
  snapshots: SnapshotWire[] = [];

  constructor(room: ClientRoom) {
    this.room = room;
    room.reconnection.minUptime = 0;
    room.onMessage(S2C.welcome, (m: Welcome) => (this.you = m.you));
    room.onMessage(S2C.lobby, (m: LobbyState) => (this.lobby = m));
    room.onMessage(S2C.round, (m: RoundInit) => this.rounds.push(m));
    room.onMessage(S2C.snapshot, (m: SnapshotWire) => this.snapshots.push(m));
    room.onMessage(S2C.pong, () => undefined);
  }

  /** Everything this client saw happen, over all rounds. */
  get events() {
    const ids = this.rounds[0]?.tanks.map((t) => t.id) ?? [];
    return this.snapshots.flatMap((s) => decodeSnapshot(s, ids).events);
  }
}

const options = (name: string, over: Partial<JoinOptions> = {}): JoinOptions => ({
  v: PROTOCOL_VERSION,
  name,
  ...over,
});
const account = (sub: string) =>
  JSON.stringify({ sub, name: `Acc ${sub}`, rating: 1000, look: PLAIN_LOOK });
const duel = { bots: false, seats: 2, target: 1 } as JoinOptions["settings"];
const create = async (o: JoinOptions) => new Player(await server.sdk.create(ROOM_NAME, o));
const join = async (code: string, o: JoinOptions) => new Player(await server.sdk.joinById(code, o));
const quick = async (o: JoinOptions) =>
  new Player(await server.sdk.joinOrCreate(ROOM_NAME, { ...o, quick: true }));
const roomOf = (p: Player) => server.getRoomById<BattleRoomView>(p.room.roomId);
const pause = (ms = 0) => new Promise((done) => setTimeout(done, ms));

/** Half a minute of match time, in ticks. */
const BUTTON_EVERY = 1800;

/** Run the match faster than real time until it is over. */
async function fastForward(player: Player): Promise<void> {
  const room = roomOf(player);
  const input = { move: false, fire: false, item: false };
  // A function, so that the compiler re-reads what a tick may have changed.
  const over = () => room.running === null;
  for (let i = 0; i < 1e6 && !over(); i++) {
    room.tick();
    // Somebody has to press a button now and then, or the match counts as abandoned. Not often:
    // minutes pass here in a moment, and too many messages in one second get a client thrown out.
    if (i % BUTTON_EVERY) continue;
    player.room.send(C2S.input, encodeInput({ seq: i + 1, tick: 0, input }));
    await pause();
  }
}

test("two players find each other by code and see the same match through to the end", async () => {
  const a = await create(options("An", { settings: { ...duel, seats: 5, bots: true } as never }));
  expect(a.room.roomId).toMatch(/^[A-Z]{4}$/);
  const b = await join(a.room.roomId, options("Bình"));
  await vi.waitFor(() => {
    expect(a.lobby?.players.map((p) => p.name)).toEqual(["An", "Bình"]);
  });
  await vi.waitFor(() => {
    expect([a.you, b.you, a.lobby?.host]).toEqual(["p1", "p2", "p1"]);
  });

  b.room.send(C2S.start); // not the host
  await pause(50);
  expect(roomOf(a).running).toBeNull();
  a.room.send(C2S.start);
  await vi.waitFor(() => {
    expect(a.lobby?.phase).toBe("playing");
  });
  await expect(join(a.room.roomId, options("Muộn"))).rejects.toThrow(/locked/);

  await fastForward(a);
  await vi.waitFor(() => {
    expect([a.lobby?.phase, b.lobby?.phase]).toEqual(["lobby", "lobby"]);
  });
  expect(a.rounds[0]?.tanks).toHaveLength(5);
  expect(b.rounds).toEqual(a.rounds);
  expect(b.snapshots).toEqual(a.snapshots);

  // What the clients saw is what the server played, and the record leads to the same end.
  const seen = a.events.map(([, e]) => e).find((e) => e.type === "matchOver");
  expect(records).toHaveLength(1);
  const replay = replayMatch(records[0] as MatchRecord);
  expect(replay.divergedAt).toBeNull();
  expect(seen).toEqual({ type: "matchOver", winner: replay.match.champion });
  expect(results).toEqual([]); // nobody had an account
});

test("a player's buttons reach the server and are acknowledged", async () => {
  const a = await create(options("An", { settings: duel as never }));
  const b = await join(a.room.roomId, options("Bình"));
  a.room.send(C2S.start);
  await vi.waitFor(() => {
    expect(roomOf(a).running).not.toBeNull();
  });
  for (let i = 0; i < 120; i++) roomOf(a).tick();
  const input = { move: true, fire: true, item: false };
  b.room.send(C2S.input, ["rubbish"]);
  b.room.send(C2S.input, encodeInput({ seq: 7, tick: 0, input }));
  await vi.waitFor(() => {
    expect(a.snapshots.at(-1)?.[4]).toEqual([0, 7]);
  });
  // The shot leaves when the button is let go.
  b.room.send(C2S.input, encodeInput({ seq: 8, tick: 0, input: { ...input, fire: false } }));
  await vi.waitFor(() => {
    expect(a.events.some(([, e]) => e.type === "shoot" && e.tank === "p2")).toBe(true);
  });
});

test("a dropped player comes back into the running round; leaving for good loses the match", async () => {
  const a = await create(options("An", { settings: duel as never, token: account("a") }));
  const b = await join(a.room.roomId, options("Bình", { token: account("b") }));
  a.room.send(C2S.start);
  await vi.waitFor(() => {
    expect(b.rounds).toHaveLength(1);
  });
  const input = { move: true, fire: false, item: false };
  b.room.send(C2S.input, encodeInput({ seq: 5, tick: 0, input }));
  await vi.waitFor(() => {
    expect(a.snapshots.at(-1)?.[4]).toEqual([0, 5]);
  });
  void b.room.leave(false);
  await vi.waitFor(() => {
    expect(a.lobby?.players[1]?.connected).toBe(false);
  });
  await vi.waitFor(
    () => {
      expect(b.rounds.at(-1)).toMatchObject({ round: 1, resumed: true, seq: 5 });
    },
    { timeout: 5000 },
  );
  expect(a.lobby?.players[1]).toMatchObject({ name: "Acc b", rating: 1000, connected: true });

  await b.room.leave();
  await vi.waitFor(() => {
    expect(a.lobby?.players).toHaveLength(1);
  });
  await fastForward(a);
  expect(results).toHaveLength(1);
  expect(results[0]).toMatchObject({
    rated: false,
    players: [
      { userId: "a", place: 1, left: false },
      { userId: "b", place: 2, left: true },
    ],
  });
});

test("two against two: players choose sides, bots fill up, a leaver is replaced", async () => {
  const teams = { mode: "teams", target: 1 } as unknown as JoinOptions["settings"];
  const a = await create(options("An", { settings: teams as never }));
  const b = await join(a.room.roomId, options("Bình"));
  const sides = () => a.lobby?.players.map((p) => p.side);
  await vi.waitFor(() => {
    expect(sides()).toEqual(["A", "B"]);
  });
  b.room.send(C2S.side, "C");
  b.room.send(C2S.side, "A");
  await vi.waitFor(() => {
    expect(sides()).toEqual(["A", "A"]);
  });
  const c = await join(a.room.roomId, options("Chi"));
  await vi.waitFor(() => {
    expect(sides()).toEqual(["A", "A", "B"]);
  });
  c.room.send(C2S.side, "A"); // full
  c.room.send(C2S.start); // not the host
  a.room.send(C2S.start);
  await vi.waitFor(() => {
    expect(a.rounds).toHaveLength(1);
  });
  const [round] = a.rounds;
  expect(round?.mode).toBe("teams");
  expect(round?.tanks.map((t) => t.side)).toEqual(["A", "A", "B", "B"]);
  b.room.send(C2S.side, "B"); // too late
  await c.room.leave();
  await fastForward(a);
  await vi.waitFor(() => {
    expect(a.lobby?.phase).toBe("lobby");
  });
  expect(sides()).toEqual(["A", "A"]);
  expect(records[0] && replayMatch(records[0]).divergedAt).toBeNull();
});

test("everybody in the room sees the look an account has put on, and nobody else's word counts", async () => {
  const look = { ...PLAIN_LOOK, pattern: "star", boom: "hearts" };
  const token = JSON.stringify({ sub: "a", name: "An", rating: 1000, look });
  const a = await create(options("An", { token, settings: duel as never }));
  const b = await join(a.room.roomId, { ...options("Bình"), look } as JoinOptions);
  await vi.waitFor(() => {
    expect(b.lobby?.players.map((p) => p.look)).toEqual([look, PLAIN_LOOK]);
  });
  a.room.send(C2S.start);
  await vi.waitFor(() => {
    expect(b.rounds[0]?.looks).toEqual({ p1: look, p2: PLAIN_LOOK });
  });
});

test("quick matches gather strangers, use the default rules and start by themselves", async () => {
  const hidden = await create(options("Riêng"));
  const a = await quick(options("An", { token: account("a"), settings: duel as never }));
  const b = await quick(options("Bình", { token: account("b") }));
  expect(a.room.roomId).not.toBe(hidden.room.roomId);
  expect(b.room.roomId).toBe(a.room.roomId);
  await vi.waitFor(() => {
    expect(b.lobby).toMatchObject({ quick: true, settings: { seats: 6, bots: true } });
  });
  expect(b.lobby?.startsIn).toBeGreaterThan(0);
  const room = roomOf(a);
  for (let i = 0; i < 15 * 60; i++) room.tick();
  // Rated matches are won by shooting, not by the help of the dead.
  expect(room.running?.game.record.config.ghosts).toBe(false);
  hidden.room.send(C2S.start);
  await vi.waitFor(() => {
    expect(roomOf(hidden).running?.game.record.config.ghosts).toBe(true);
  });
  await a.room.leave();
  await b.room.leave();
  await vi.waitFor(() => {
    expect(results).toHaveLength(1);
  });
  expect(results[0]?.rated).toBe(true);
});

test("an account cannot take two seats", async () => {
  const a = await create(options("An", { token: account("a") }));
  await expect(join(a.room.roomId, options("An", { token: account("a") }))).rejects.toMatchObject({
    code: JOIN_ERROR.alreadyInRoom,
  });
});

test("a full quick room stays closed after the match; newcomers get another one", async () => {
  const six = [];
  for (let i = 0; i < 6; i++) six.push(await quick(options(`P${i}`)));
  const [a] = six;
  if (!a) throw new Error("no player");
  expect(new Set(six.map((p) => p.room.roomId)).size).toBe(1);
  a.room.send(C2S.start);
  await vi.waitFor(() => {
    expect(roomOf(a).running).not.toBeNull();
  });
  // Six people without a bot never finish by themselves: pretend they did.
  const game = roomOf(a).running?.game;
  if (game) game.step = () => ({ round: null, snapshot: null, finished: true });
  await vi.waitFor(() => {
    expect(a.lobby?.phase).toBe("lobby");
  });
  const late = await quick(options("Muộn"));
  expect(late.room.roomId).not.toBe(a.room.roomId);
  await six[5]?.room.leave();
  await vi.waitFor(() => {
    expect(roomOf(a).locked).toBe(false);
  });
});

test("a start that cannot happen leaves the seat of a dropped player alone", async () => {
  const a = await create(options("An", { settings: duel as never }));
  const b = await join(a.room.roomId, options("Bình"));
  void b.room.leave(false);
  await vi.waitFor(() => {
    expect(a.lobby?.players[1]?.connected).toBe(false);
  });
  a.room.send(C2S.start);
  await vi.waitFor(
    () => {
      expect(a.lobby?.players[1]?.connected).toBe(true);
    },
    { timeout: 5000 },
  );
  expect(roomOf(a).running).toBeNull();
});

test("a match nobody plays is closed without a result", async () => {
  // Long enough: the shrinking arena decides a round every half minute even if nobody moves.
  const settings = { ...duel, target: 10 } as never;
  const a = await create(options("An", { settings, token: account("a") }));
  const b = await join(a.room.roomId, options("Bình", { token: account("b") }));
  const gone = Promise.all([a, b].map((p) => new Promise((done) => p.room.onLeave(done))));
  a.room.send(C2S.start);
  await vi.waitFor(() => {
    expect(roomOf(a).running).not.toBeNull();
  });
  const room = roomOf(a);
  for (let i = 0; i < 5 * 60 * 60 + 60 && room.running; i++) room.tick();
  await gone;
  expect(results).toEqual([]);
  expect(records).toHaveLength(1);
});

test("an account that reloaded the page in the lobby gets back in at once", async () => {
  const a = await create(options("An", { token: account("a") }));
  const b = await join(a.room.roomId, options("Bình", { token: account("b") }));
  b.room.reconnection.enabled = false;
  void b.room.leave(false);
  await vi.waitFor(() => {
    expect(a.lobby?.players[1]?.connected).toBe(false);
  });
  await join(a.room.roomId, options("Bình", { token: account("b") }));
  await vi.waitFor(() => {
    expect(a.lobby?.players.map((p) => p.connected)).toEqual([true, true]);
  });
});

test("old clients, hasty addresses and too many rooms are turned away", async () => {
  await expect(create({ ...options("Cũ"), v: 0 })).rejects.toMatchObject({
    code: JOIN_ERROR.version,
  });
  await expect(join("ZZZZ", options("Lạc"))).rejects.toThrow(/not found/);
  for (let i = 0; i < MAX_ROOMS; i++) await create(options("An"));
  await expect(create(options("An"))).rejects.toMatchObject({ code: JOIN_ERROR.busy });
  joins = new KeyedLimiter(2);
  for (let i = 0; i < 2; i++) await expect(join("ZZZZ", options("Dò"))).rejects.toThrow(/found/);
  await expect(join("ZZZZ", options("Dò"))).rejects.toMatchObject({ code: JOIN_ERROR.tooFast });
});

test("one address cannot fill the server with private rooms", async () => {
  roomsPerAddress = 2;
  try {
    const first = await create(options("An"));
    await create(options("An"));
    await expect(create(options("An"))).rejects.toMatchObject({ code: JOIN_ERROR.tooFast });
    // A room that has closed makes place for another.
    await first.room.leave();
    await vi.waitFor(() => create(options("An")), 3000);
  } finally {
    roomsPerAddress = MAX_ROOMS + 1;
  }
});

test("a flood of messages gets the sender disconnected, not the room", async () => {
  const a = await create(options("An", { settings: { ...duel, seats: 3 } as never }));
  const b = await join(a.room.roomId, options("Phá"));
  b.room.reconnection.enabled = false;
  const gone = new Promise<number>((done) => b.room.onLeave(done));
  for (let i = 0; i < 400; i++) b.room.send(C2S.ping, i);
  await gone;
  await vi.waitFor(() => {
    expect(a.lobby?.players.some((p) => p.name === "Phá" && p.connected)).toBe(false);
  });
});

test("nobody can have the colour somebody else in the room chose first", async () => {
  const [gold, pink] = PLAYER_COLORS as [string, string];
  const [bot] = BOTS;
  const red = bot?.color ?? "";
  const settings = { bots: true, seats: 6, target: 1 } as never;
  const a = await create(options("An", { settings, color: pink }));
  const b = await join(a.room.roomId, options("Bình", { color: pink }));
  const c = await join(a.room.roomId, options("Chi", { color: "url(evil)" }));
  const colors = () => a.lobby?.players.map((p) => p.color);
  const third = PLAYER_COLORS[2];
  await vi.waitFor(() => {
    expect(colors()).toEqual([pink, gold, third]);
  });
  b.room.send(C2S.color, pink); // An's
  b.room.send(C2S.color, "#123456");
  b.room.send(C2S.color, { evil: true });
  b.room.send(C2S.color, red);
  await vi.waitFor(() => {
    expect(colors()).toEqual([pink, red, third]);
  });
  // Free again once the owner has another one, or has left.
  c.room.send(C2S.color, gold);
  await vi.waitFor(() => {
    expect(colors()).toEqual([pink, red, gold]);
  });
  await c.room.leave();
  await vi.waitFor(() => {
    expect(colors()).toEqual([pink, red]);
  });
  b.room.send(C2S.color, gold);
  a.room.send(C2S.color, red); // Bình had it until just now, or still has it
  await vi.waitFor(() => {
    expect(colors()?.[1]).toBe(gold);
  });
  a.room.send(C2S.color, red);
  await vi.waitFor(() => {
    expect(colors()).toEqual([red, gold]);
  });
  a.room.send(C2S.start);
  await vi.waitFor(() => {
    expect(a.rounds).toHaveLength(1);
  });
  b.room.send(C2S.color, pink); // too late
  await pause(50);
  expect(colors()).toEqual([red, gold]);
  const tanks = a.rounds[0]?.tanks.map((t) => t.color) ?? [];
  expect(tanks.slice(0, 2)).toEqual([red, gold]);
  expect(new Set(tanks).size).toBe(6);
});
