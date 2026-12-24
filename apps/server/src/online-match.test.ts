import { parseRecord, replayMatch } from "@tank/core";
import { DEFAULT_ROOM, type RoomSettings } from "@tank/protocol";
import { expect, test } from "vitest";
import { OnlineMatch } from "./online-match.ts";

const people = ["p1", "p2"].map((id) => ({
  id,
  name: id.toUpperCase(),
  color: "#fff",
  userId: `user-${id}`,
}));
const start = (over: Partial<RoomSettings> = {}, seed = 3) =>
  new OnlineMatch({ ...DEFAULT_ROOM, ...over }, people, seed);
const NOW = new Date(0);
const result = (m: OnlineMatch) => m.result("id", true, NOW, NOW);

test("a whole match with bots: rounds are announced, a champion ends it, the record replays", () => {
  const m = start({ target: 1 });
  const rounds: number[] = [];
  let finished = false;
  let gap = 0;
  let lastSnapshot = 0;
  for (let i = 0; i < 1e5 && !finished; i++) {
    const frame = m.step();
    if (frame.round) rounds.push(frame.round.round);
    if (frame.snapshot) {
      gap = Math.max(gap, frame.snapshot[0] - lastSnapshot);
      lastSnapshot = frame.snapshot[0];
    }
    finished = frame.finished;
  }
  expect(finished).toBe(true);
  expect(gap).toBe(3);
  expect(rounds).toEqual(rounds.map((_, i) => i + 1));
  const { players, rounds: played } = result(m);
  expect(played).toBe(rounds.length);
  expect(players).toHaveLength(6);
  expect(players[0]).toMatchObject({ place: 1, wins: 1 });
  expect(players.filter((p) => p.place === 1)).toHaveLength(1);
  expect(replayMatch(parseRecord(JSON.parse(JSON.stringify(m.record)))).divergedAt).toBeNull();
});

test("a player who leaves a duel loses it, whatever the score", () => {
  const m = start({ bots: false, seats: 2 });
  for (let i = 0; i < 200; i++) m.step();
  m.drop("p1");
  m.drop("p1");
  let ticks = 0;
  while (!m.step().finished) ticks++;
  expect(ticks).toBeLessThan(400);
  expect(result(m).players).toMatchObject([
    { userId: "user-p2", place: 1, left: false },
    { userId: "user-p1", place: 2, left: true },
  ]);
});

test("leaving during the final result screen does not change the result", () => {
  const m = start({ target: 1 });
  while (!m.decided) m.step();
  const before = result(m);
  m.drop("p2");
  m.drop("p1");
  expect(result(m)).toEqual(before);
});

test("when everybody leaves, the last one to go is ranked highest among them", () => {
  const m = start();
  for (let i = 0; i < 200; i++) m.step();
  m.drop("p2");
  m.drop("p1");
  const places = Object.fromEntries(result(m).players.map((p) => [p.name, p.place]));
  expect(places.P1).toBe(5);
  expect(places.P2).toBe(6);
});

test("team mates share the place, and the record of a team match replays", () => {
  const sides = people.map((p) => ({ ...p, side: "B" as const }));
  const settings = { ...DEFAULT_ROOM, mode: "teams" as const, seats: 4, target: 2 };
  for (const seed of [1, 2, 3]) {
    const m = new OnlineMatch(settings, sides, seed);
    while (!m.decided) m.step();
    const { players } = result(m);
    const places = players.filter((p) => p.userId !== null).map((p) => p.place);
    // Two winners, then two losers: bots of earlier rounds are not listed.
    expect(players.map((p) => p.place)).toEqual([1, 1, 3, 3]);
    expect(places[0]).toBe(places[1]);
    expect(places[0] === 1).toBe(m.roundInit().wins.B === 2);
    expect(replayMatch(m.record).divergedAt).toBeNull();
  }
});

test("capture the flag: a bot drives on for whoever leaves, and the record replays", () => {
  const settings = { ...DEFAULT_ROOM, mode: "ctf" as const, seats: 4, target: 1 };
  const m = new OnlineMatch(settings, [{ ...people[0], side: "A" } as (typeof people)[0]], 5);
  for (let i = 0; i < 1500; i++) m.step();
  m.drop("p1");
  const kills = result(m).players.find((p) => p.userId !== null)?.kills;
  while (!m.decided) m.step();
  const { players } = result(m);
  expect(players).toHaveLength(4);
  expect(players.at(-1)).toMatchObject({ userId: "user-p1", left: true, wins: 0, kills });
  expect(replayMatch(m.record).divergedAt).toBeNull();
});

test("whoever leaves before the first tick is listed once", () => {
  const settings = { ...DEFAULT_ROOM, mode: "ctf" as const, seats: 4, target: 1 };
  const m = new OnlineMatch(settings, people, 5);
  m.drop("p1");
  while (!m.decided) m.step();
  expect(result(m).players).toHaveLength(4);
});

test("whoever leaves a team comes last, even if the side goes on to win", () => {
  const four = ["p1", "p2", "p3", "p4"].map((id, i) => ({
    ...{ id, name: id, color: "#fff", userId: id },
    side: i < 2 ? ("A" as const) : ("B" as const),
  }));
  const settings = { ...DEFAULT_ROOM, mode: "teams" as const, seats: 4, target: 2 };
  let wonWithout = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const m = new OnlineMatch(settings, four, seed);
    for (let i = 0; i < 200; i++) m.step();
    m.drop("p1");
    while (!m.decided) m.step();
    const { players } = result(m);
    expect(players.at(-1)).toMatchObject({ userId: "p1", left: true, wins: 0 });
    expect(players.filter((p) => p.place === players.at(-1)?.place)).toHaveLength(1);
    if (m.roundInit().wins.A === 2) wonWithout++;
  }
  expect(wonWithout).toBeGreaterThan(0);
});

test("a reloaded page is told where to go on counting, and is listened to again", () => {
  const m = start({ bots: false, seats: 2 });
  const input = { move: true, fire: false, item: false };
  for (let seq = 1; seq <= 40; seq++) {
    m.push("p1", { seq, tick: 0, input });
    m.step();
  }
  m.release("p1");
  const back = m.roundInit("p1");
  expect(back).toMatchObject({ resumed: true, seq: 40 });
  expect(m.roundInit()).toMatchObject({ resumed: false, seq: 0 });
  m.push("p1", { seq: back.seq + 1, tick: 0, input });
  let acks: number[] | undefined;
  for (let i = 0; i < 6; i++) acks = m.step().snapshot?.[4] ?? acks;
  expect(acks).toEqual([41, 0]);
});

test("inputs move the tank of their player only", () => {
  const m = start({ bots: false, seats: 2 });
  const snapshot = () => {
    for (;;) {
      const s = m.step().snapshot;
      if (s) return s;
    }
  };
  while (snapshot()[2] === 0);
  const before = snapshot();
  m.push("p1", { seq: 1, tick: 0, input: { move: true, fire: false, item: false } });
  m.push("nobody", { seq: 1, tick: 0, input: { move: true, fire: false, item: false } });
  for (let i = 0; i < 5; i++) snapshot();
  const after = snapshot();
  expect(after[4]).toEqual([1, 0]);
  const at = (s: typeof after, i: number) => s[5][i]?.slice(0, 2);
  expect(at(after, 0)).not.toEqual(at(before, 0));
  expect(at(after, 1)).toEqual(at(before, 1));
});
