import { COUNTDOWN, hashState, MatchRecorder } from "@tank/core";
import {
  DAILY,
  DailyTally,
  packRun,
  type DailyBoard,
  type DailyChallenge,
  type DailyRun,
  type DailyVerdict,
  type NewSession,
} from "@tank/protocol";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { memoryDatabase } from "../dev/memory-database.ts";
import { createApi } from "../src/app.ts";
import type { Database } from "../src/database.ts";

type Api = Awaited<ReturnType<typeof createApi>>;
let api: Api;
let db: Database;
let url: string;
let now: Date;
let address = 0;

beforeAll(async () => {
  db = await memoryDatabase(new URL("../prisma/migrations/", import.meta.url));
  api = await createApi({
    config: {
      ...{ jwtSecret: "s".repeat(40), serviceToken: "t".repeat(40) },
      ...{ accountsPerMinute: 10, corsOrigins: [], trustProxy: true },
    },
    database: db,
    verifyGoogle: () => Promise.resolve(null),
    now: () => now,
  });
  await api.listen(0, "127.0.0.1");
  url = await api.getUrl();
}, 60_000);
afterAll(() => api.close());
beforeEach(async () => {
  address++;
  now = new Date("2026-12-24T05:00:00Z");
  await db.user.deleteMany();
});

interface Answer<T> {
  status: number;
  body: T;
}
async function call<T = unknown>(
  method: string,
  path: string,
  body?: unknown,
  token?: string,
): Promise<Answer<T>> {
  const response = await fetch(url + path, {
    method,
    headers: {
      "x-forwarded-for": `10.0.1.${address}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: (await response.json()) as T };
}
const guest = async (name: string) =>
  (await call<NewSession>("POST", "/auth/guest", { name })).body;
const today = async () => (await call<DailyChallenge>("GET", "/daily")).body;
const submit = (who: NewSession, run: unknown) =>
  call<DailyVerdict>("POST", "/daily/runs", run, who.access);
const board = async () => (await call<DailyBoard>("GET", "/daily/leaderboard")).body.rows;

/** Play the challenge badly, but in a different way for each `style`. */
function play({ day, seed, config }: DailyChallenge, style: number) {
  const recorder = new MatchRecorder(config, 0, seed, 1e6);
  const tally = new DailyTally();
  for (let i = 0; tally.rounds < DAILY.rounds; i++) {
    const input = { move: i % 97 < 20 * style, fire: i % (20 + style) === 0, item: i % 300 === 0 };
    tally.watch(recorder.step({ [DAILY.me]: input }));
  }
  const run = packRun(day, recorder.record, hashState(recorder.match.game));
  return { run, score: tally.score(run.ticks) };
}

it("gives everybody the same rounds, new ones every Vietnamese day", async () => {
  const first = await today();
  expect(first).toMatchObject({ day: "2026-12-24", config: { bots: 5, control: "spin" } });
  expect(await today()).toEqual(first);
  now = new Date("2026-12-24T17:00:00Z");
  const next = await today();
  expect(next.day).toBe("2026-12-25");
  expect(next.seed).not.toBe(first.seed);
});

it("works out the score itself and keeps the best run of each person", async () => {
  const challenge = await today();
  const [a, b] = [await guest("An"), await guest("Bình")];
  const runs = [1, 2, 3].map((style) => play(challenge, style));
  const better = (x: (typeof runs)[number], y: (typeof runs)[number]) =>
    y.score.points - x.score.points || x.score.ticks - y.score.ticks;
  const [best, middle, worst] = runs.toSorted(better);
  if (!best || !middle || !worst) throw new Error("three runs");

  expect((await submit(a, middle.run)).body).toEqual({
    ...{ score: middle.score, best: middle.score, rank: 1, attemptsLeft: DAILY.attempts - 1 },
  });
  expect((await submit(a, worst.run)).body).toMatchObject({
    ...{ score: worst.score, best: middle.score, attemptsLeft: DAILY.attempts - 2 },
  });
  expect((await submit(b, best.run)).body.rank).toBe(1);
  expect(await board()).toEqual([
    { id: b.account.id, name: "Bình", rank: 1, ...best.score },
    { id: a.account.id, name: "An", rank: 2, ...middle.score },
  ]);
  expect((await submit(a, best.run)).body).toMatchObject({ best: best.score, rank: 1 });
  expect((await board()).map((r) => r.rank)).toEqual([1, 1]);
});

it("refuses runs that were tampered with, cut short or drawn out", async () => {
  const challenge = await today();
  const me = await guest("An");
  const { run } = play(challenge, 2);
  // As play begins, when the tank is there for sure: buttons do nothing in a countdown, or once
  // it has been destroyed, and leaving those out gives the same run.
  const go = run.inputs.findIndex((n) => n >> 3 > COUNTDOWN.from * COUNTDOWN.beatTicks);
  const half = run.inputs.length >> 1;
  const bad: DailyRun[] = [
    { ...run, inputs: run.inputs.toSpliced(go, 12) },
    { ...run, inputs: run.inputs.map((n, i) => (i > half ? n ^ 1 : n)) },
    { ...run, inputs: [...run.inputs, run.ticks * 8 + 15] },
    { ...run, inputs: run.inputs.toReversed() },
    { ...run, hash: "00000000" },
    { ...run, ticks: run.ticks - 1 },
    { ...run, ticks: run.ticks + 1 },
  ];
  for (const r of bad) expect((await submit(me, r)).status).toBe(422);
  expect(await board()).toEqual([]);
});

it("refuses other days and other rules, with some patience around midnight", async () => {
  const me = await guest("An");
  now = new Date("2026-12-24T16:58:00Z");
  const { run } = play(await today(), 1);
  expect((await submit(me, { ...run, rules: run.rules - 1 })).status).toBe(409);
  now = new Date("2026-12-24T17:05:00Z");
  expect((await submit(me, run)).status).toBe(200);
  expect((await submit(me, { ...run, day: "2026-12-25" })).status).toBe(422);
  expect((await submit(me, { ...run, day: "2026-12-26" })).status).toBe(422);
  now = new Date("2026-12-24T17:16:00Z");
  expect((await submit(me, run)).status).toBe(422);
  expect(await board()).toEqual([]);
});

it("takes only well-formed runs of signed-in people, and only so many", async () => {
  const { run } = play(await today(), 1);
  const me = await guest("An");
  expect((await call("POST", "/daily/runs", run)).status).toBe(401);
  for (const bad of [
    { ...run, points: 99 },
    { ...run, ticks: DAILY.maxTicks + 1 },
    { ...run, inputs: Array(DAILY.maxInputs + 1).fill(8) },
    { ...run, inputs: ["8"] },
    { ...run, day: "today" },
  ])
    expect((await submit(me, bad)).status).toBe(400);
  const codes = [];
  for (let i = 0; i <= DAILY.attempts; i++) {
    address++; // otherwise the limit per address comes first
    codes.push((await submit(me, run)).status);
  }
  expect(codes).toEqual([...Array<number>(DAILY.attempts).fill(200), 403]);
  await db.user.deleteMany();
  expect((await submit(me, run)).status).toBe(401);
});

it("limits how often one address can have runs checked", async () => {
  const codes = [];
  for (let i = 0; i < 11; i++) codes.push((await call("POST", "/daily/runs", {})).status);
  expect(codes).toEqual([...Array<number>(10).fill(401), 429]);
});
