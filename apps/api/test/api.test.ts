import { randomUUID } from "node:crypto";
import type {
  Account,
  HistoryPage,
  LeaderboardRow,
  MatchResult,
  NewSession,
  PlayerResult,
  PlayerTotals,
  Profile,
  SignedIn,
} from "@tank/protocol";
import { PLAIN_LOOK, TOKEN_AUDIENCE, TOKEN_ISSUER } from "@tank/protocol";
import { decodeJwt, jwtVerify, SignJWT } from "jose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { memoryDatabase } from "../dev/memory-database.ts";
import { createApi } from "../src/app.ts";
import type { Database } from "../src/database.ts";

const JWT_SECRET = "test-secret-test-secret-test-secret";
const SERVICE_TOKEN = "test-token-test-token-test-token-test";

type Api = Awaited<ReturnType<typeof createApi>>;
let api: Api;
let db: Database;
let url: string;
/** Every test comes from its own address, so that they do not share a rate limit. */
let address = 0;

beforeAll(async () => {
  db = await memoryDatabase(new URL("../prisma/migrations/", import.meta.url));
  api = await createApi({
    config: {
      jwtSecret: JWT_SECRET,
      serviceToken: SERVICE_TOKEN,
      accountsPerMinute: 10,
      corsOrigins: ["http://game.test"],
      trustProxy: true,
    },
    database: db,
    // "google:<sub>" stands for a valid ID token of that person.
    verifyGoogle: (token) => Promise.resolve(token.startsWith("google:") ? token.slice(7) : null),
  });
  await api.listen(0, "127.0.0.1");
  url = await api.getUrl();
}, 60_000);

afterAll(async () => {
  await api.close();
});

beforeEach(async () => {
  address++;
  await db.match.deleteMany();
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
      "x-forwarded-for": `10.0.0.${address}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : null) as T };
}

const guest = async (name: string) =>
  (await call<NewSession>("POST", "/auth/guest", { name })).body;

const PASSWORD = "mật khẩu dài";
const register = (who: NewSession, username: string, password = PASSWORD) =>
  call<SignedIn>("POST", "/auth/register", { username, password }, who.access);
const login = (username: string, password = PASSWORD) =>
  call<NewSession>("POST", "/auth/login", { username, password });
const link = (who: SignedIn, sub: string) =>
  call<SignedIn>("PUT", "/me/google", { credential: `google:${sub}` }, who.access);

function player(who: NewSession | null, place: number, more: Partial<PlayerResult> = {}) {
  return {
    userId: who?.account.id ?? null,
    botId: null,
    name: who?.account.name ?? "Khách",
    color: "#3f6fb0",
    ...{ wins: 5 - place, kills: 1, place, left: false },
    ...more,
  };
}

function match(players: PlayerResult[], more: Partial<MatchResult> = {}): MatchResult {
  return {
    id: randomUUID(),
    startedAt: "2026-01-01T10:00:00.000Z",
    endedAt: "2026-01-01T10:03:20.000Z",
    ...{ control: "spin", map: "maze", target: 5, rounds: 8, rated: true },
    players,
    ...more,
  };
}

const report = (result: unknown, token = SERVICE_TOKEN) =>
  call("POST", "/internal/matches", result, token);

describe("accounts", () => {
  it("opens a guest account whose token the game server accepts", async () => {
    const { status, body } = await call<NewSession>("POST", "/auth/guest", { name: "  An  " });
    expect(status).toBe(201);
    expect(body.account).toMatchObject({ name: "An", username: null, linked: false, rating: 1000 });

    const { payload } = await jwtVerify(body.access, new TextEncoder().encode(JWT_SECRET), {
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    });
    expect(payload).toMatchObject({ sub: body.account.id, name: "An", rating: 1000 });
    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(15 * 60);
  });

  it("makes up a name for guests without one", async () => {
    const { body } = await call<NewSession>("POST", "/auth/guest", {});
    expect(body.account.name).toMatch(/^\S+ \S+ \d{3}$/);
  });

  it("keeps a device signed in and stores only the hash of its token", async () => {
    const { refresh, account } = await guest("An");
    const again = await call<SignedIn>("POST", "/auth/refresh", { refresh });
    expect(again).toMatchObject({ status: 200, body: { account } });
    const me = await call<Account>("GET", "/me", undefined, again.body.access);
    expect(me.body).toEqual(account);
    const [session] = await db.session.findMany();
    expect(session?.tokenHash).not.toContain(refresh);
  });

  it("ends a session on signing out and after its time", async () => {
    const { refresh } = await guest("An");
    expect((await call("DELETE", "/auth/session", { refresh })).status).toBe(204);
    expect((await call("POST", "/auth/refresh", { refresh })).status).toBe(401);

    const other = await guest("Bình");
    await db.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    const late = await call("POST", "/auth/refresh", { refresh: other.refresh });
    expect(late).toEqual({
      status: 401,
      body: { statusCode: 401, message: "This session has ended" },
    });
  });

  it("renames and puts the new name into the token", async () => {
    const { access } = await guest("An");
    const { body } = await call<SignedIn>("PATCH", "/me", { name: "Bảo" }, access);
    expect(body.account.name).toBe("Bảo");
    expect((await call<Account>("GET", "/me", undefined, body.access)).body.name).toBe("Bảo");
    expect((await call("PATCH", "/me", { name: "   " }, access)).status).toBe(400);
  });

  it("refuses missing, foreign and expired tokens", async () => {
    const { account } = await guest("An");
    const forged = (secret: string, expires: string) =>
      new SignJWT({ name: "An", rating: 1000 })
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(account.id)
        .setIssuer(TOKEN_ISSUER)
        .setAudience(TOKEN_AUDIENCE)
        .setExpirationTime(expires)
        .sign(new TextEncoder().encode(secret));
    expect((await call("GET", "/me")).status).toBe(401);
    const foreign = await forged("another-secret-another-secret-another", "15m");
    expect((await call("GET", "/me", undefined, foreign)).status).toBe(401);
    const expired = await forged(JWT_SECRET, "-1s");
    expect((await call("GET", "/me", undefined, expired)).status).toBe(401);
  });

  it("registers the guest, who keeps everything and gets in from another device", async () => {
    const me = await guest("An");
    await report(match([player(me, 1), player(await guest("Bình"), 2)]));
    const { status, body } = await register(me, " An_99 ");
    expect(status).toBe(201);
    expect(body.account).toEqual({ ...me.account, username: "an_99", rating: 1016 });
    // This device stays signed in with the token it had.
    const { refresh } = me;
    expect((await call("POST", "/auth/refresh", { refresh })).status).toBe(200);

    const elsewhere = await login("AN_99");
    expect(elsewhere).toMatchObject({ status: 201, body: { account: body.account } });
    expect(elsewhere.body.refresh).not.toBe(refresh);
    const row = await db.user.findUniqueOrThrow({ where: { username: "an_99" } });
    expect(row.passwordHash).toMatch(/^scrypt\$/);
    expect(JSON.stringify(elsewhere.body)).not.toContain("scrypt");
  });

  it("gives a username to one account only, and an account only one", async () => {
    const [a, b] = [await guest("An"), await guest("Bình")];
    const race = await Promise.all([register(a, "same"), register(b, "SAME")]);
    expect(race.map((r) => r.status).sort()).toEqual([201, 409]);
    const winner = race[0].status === 201 ? a : b;
    expect((await register(winner, "other", "another password")).status).toBe(403);
    expect((await login("same")).status).toBe(201);
    expect((await login("other", "another password")).status).toBe(401);
  });

  it("does not tell a wrong password from an unknown username", async () => {
    await register(await guest("An"), "an_99");
    const wrong = await login("an_99", "wrong password");
    expect(wrong).toEqual({
      status: 401,
      body: { statusCode: 401, message: "Wrong username or password" },
    });
    expect(await login("nobody")).toEqual(wrong);
  });

  it("refuses bad usernames, bad passwords and registering without an account", async () => {
    const me = await guest("An");
    for (const [username, password] of [
      ["ab", PASSWORD],
      ["thái", PASSWORD],
      ["a".repeat(21), PASSWORD],
      ["an_99", "1234567"],
      ["an_99", "x".repeat(129)],
    ] as const)
      expect((await register(me, username, password)).status).toBe(400);
    const nobody = await call("POST", "/auth/register", { username: "an_99", password: PASSWORD });
    expect(nobody.status).toBe(401);
  });

  it("limits how often an address can guess a password", async () => {
    const codes = [];
    for (let i = 0; i < 11; i++) codes.push((await login("an_99", "guess number x")).status);
    expect(codes).toEqual([...Array<number>(10).fill(401), 429]);
  });

  it("lets a linked Google account in, and never opens an account for one", async () => {
    const google = (sub: string) =>
      call<NewSession>("POST", "/auth/google", { credential: `google:${sub}` });
    const me = await guest("An");
    expect((await google("1")).status).toBe(404);
    expect((await link(me, "1")).status).toBe(403); // a guest has to register first
    await register(me, "an_99");
    const linked = await link(me, "1");
    expect(linked).toMatchObject({ status: 200, body: { account: { linked: true } } });
    expect((await link(me, "1")).status).toBe(200);
    expect((await link(me, "2")).status).toBe(403);
    expect((await google("1")).body.account).toEqual(linked.body.account);
    expect((await login("an_99")).status).toBe(201);

    const other = await guest("Bình");
    await register(other, "binh");
    expect((await link(other, "1")).status).toBe(409);
    expect(await db.user.count()).toBe(2);
    expect((await call("POST", "/auth/google", { credential: "nonsense" })).status).toBe(401);
  });

  it("keeps letting in people who only have Google, who can add a password", async () => {
    const { account } = await guest("An");
    await db.user.update({ where: { id: account.id }, data: { googleSub: "1" } });
    const { body } = await call<NewSession>("POST", "/auth/google", { credential: "google:1" });
    expect(body.account).toMatchObject({ id: account.id, username: null, linked: true });
    expect((await register(body, "an_99")).body.account).toMatchObject({ linked: true });
    expect((await login("an_99")).body.account.id).toBe(account.id);
  });

  it("changes the password for who knows the old one, and signs other devices out", async () => {
    const me = await guest("An");
    const change = (current: string, password: string, token?: string) =>
      call<NewSession>("PUT", "/me/password", { current, password }, token);
    // A guest has no password to change.
    expect((await change(PASSWORD, "new password", me.access)).status).toBe(403);
    await register(me, "an_99");
    const elsewhere = (await login("an_99")).body;
    const stranger = await guest("Bình");

    expect((await change("wrong password", "new password", me.access)).status).toBe(403);
    expect((await change(PASSWORD, "short", me.access)).status).toBe(400);
    expect((await change(PASSWORD, "new password")).status).toBe(401);
    expect((await login("an_99")).status).toBe(201); // nothing has changed so far

    const { status, body } = await change(PASSWORD, "new password", me.access);
    expect([status, body.account.username]).toEqual([200, "an_99"]);
    const refresh = async ({ refresh }: NewSession) =>
      (await call("POST", "/auth/refresh", { refresh })).status;
    expect(await refresh(body)).toBe(200);
    expect(await refresh(me)).toBe(401);
    expect(await refresh(elsewhere)).toBe(401);
    expect(await refresh(stranger)).toBe(200);
    expect((await login("an_99")).status).toBe(401);
    expect((await login("an_99", "new password")).status).toBe(201);
  });

  it("lets the linked Google account, and no other, set a new password", async () => {
    const reset = (credential: string) =>
      call<NewSession>("POST", "/auth/reset", { credential, password: "new password" });
    const me = await guest("An");
    await register(me, "an_99");
    expect((await reset("google:1")).status).toBe(404);
    await link(me, "1");
    expect((await reset("google:2")).status).toBe(404);
    expect((await reset("nonsense")).status).toBe(401);
    expect((await login("an_99")).status).toBe(201);

    const { status, body } = await reset("google:1");
    expect(status).toBe(201);
    expect(body.account).toMatchObject({ id: me.account.id, username: "an_99", linked: true });
    expect((await call("POST", "/auth/refresh", { refresh: me.refresh })).status).toBe(401);
    expect((await login("an_99")).status).toBe(401);
    expect((await login("an_99", "new password")).status).toBe(201);

    // Without a username there is nothing the password would belong to.
    const { account } = await guest("Bình");
    await db.user.update({ where: { id: account.id }, data: { googleSub: "3" } });
    expect((await reset("google:3")).status).toBe(403);
  });

  it("refuses unknown and malformed fields with one shape of error", async () => {
    const { status, body } = await call("POST", "/auth/guest", { name: "An", rating: 9000 });
    expect(status).toBe(400);
    expect(body).toEqual({ statusCode: 400, message: "property rating should not exist" });
    expect((await call("POST", "/auth/refresh", { refresh: 5 })).status).toBe(400);
    expect((await call("GET", "/nowhere")).body).toMatchObject({ statusCode: 404 });
  });

  it("limits how many accounts an address can open", async () => {
    const codes = [];
    for (let i = 0; i < 11; i++) codes.push((await call("POST", "/auth/guest", {})).status);
    expect(codes).toEqual([...Array<number>(10).fill(201), 429]);
  });
});

describe("matches", () => {
  it("stores a rated match once and moves ratings", async () => {
    const [a, b] = [await guest("An"), await guest("Bình")];
    const result = match([player(a, 1), player(b, 2)]);
    expect((await report(result)).status).toBe(204);
    expect((await report(result)).status).toBe(204);

    expect((await call<Profile>("GET", `/players/${a.account.id}`)).body).toEqual({
      ...{ id: a.account.id, name: "An", rating: 1016, games: 1, wins: 1, rank: 1 },
    });
    expect((await call<Profile>("GET", `/players/${b.account.id}`)).body).toMatchObject({
      ...{ rating: 984, games: 1, wins: 0, rank: 2 },
    });
    // The next token carries the new rating.
    const { refresh } = a;
    const { body } = await call<SignedIn>("POST", "/auth/refresh", { refresh });
    expect(body.account.rating).toBe(1016);
  });

  it("survives the same people finishing several matches at once", async () => {
    const [a, b] = [await guest("An"), await guest("Bình")];
    const results = [
      match([player(a, 1), player(b, 2)]),
      match([player(b, 1), player(a, 2)]),
      match([player(a, 1), player(b, 2)]),
    ];
    const answers = await Promise.all(results.map((r) => report(r)));
    expect(answers.map((r) => r.status)).toEqual([204, 204, 204]);
    const rows = (await call<LeaderboardRow[]>("GET", "/leaderboard")).body;
    expect(rows.map((r) => r.games)).toEqual([3, 3]);
    expect(rows.reduce((sum, r) => sum + r.rating, 0)).toBe(2000);
  });

  it("leaves ratings alone in unrated matches and against nobody", async () => {
    const [a, b] = [await guest("An"), await guest("Bình")];
    await report(match([player(a, 1), player(b, 2)], { rated: false }));
    await report(match([player(a, 1), player(null, 2), player(null, 3, { botId: "sniper" })]));
    expect((await call<Profile>("GET", `/players/${a.account.id}`)).body).toMatchObject({
      ...{ rating: 1000, games: 0, rank: null },
    });
    expect((await call("GET", "/leaderboard")).body).toEqual([]);
    const { body } = await call<HistoryPage>("GET", `/players/${a.account.id}/matches`);
    expect(body.matches.map((m) => [m.rated, m.ratingChange])).toEqual([
      [false, null],
      [false, null],
    ]);
  });

  it("does not count a win for the best account when somebody else won", async () => {
    const [a, b] = [await guest("An"), await guest("Bình")];
    await report(match([player(null, 1), player(a, 2), player(b, 3)]));
    expect((await call<Profile>("GET", `/players/${a.account.id}`)).body).toMatchObject({
      ...{ rating: 1016, games: 1, wins: 0 },
    });
  });

  it("shows history page by page, latest first", async () => {
    const [a, b] = [await guest("An"), await guest("Bình")];
    const ids: string[] = [];
    for (let i = 0; i < 23; i++) {
      const result = match([player(b, 2), player(a, 1)]);
      ids.unshift(result.id);
      await report(result);
    }
    const path = `/players/${a.account.id}/matches`;
    const first = (await call<HistoryPage>("GET", path)).body;
    const second = (await call<HistoryPage>("GET", `${path}?before=${first.next ?? ""}`)).body;
    expect([...first.matches, ...second.matches].map((m) => m.id)).toEqual(ids);
    expect(second.next).toBeNull();
    const last = second.matches.at(-1);
    expect(last).toMatchObject({ seconds: 200, control: "spin", rated: true, ratingChange: 16 });
    expect(last?.players.map((p) => p.name)).toEqual(["An", "Bình"]);
    expect((await call("GET", `${path}?before=x`)).status).toBe(400);
  });

  it("adds up what a person has done, each match once and days by the Vietnamese clock", async () => {
    const [a, b] = [await guest("An"), await guest("Bình")];
    const totals = async (who: NewSession) =>
      (await call<PlayerTotals>("GET", `/players/${who.account.id}/totals`)).body;
    expect(await totals(a)).toEqual({ matches: 0, wins: 0, kills: 0, days: 0 });
    const first = match([player(a, 1, { kills: 7 }), player(b, 2)], {
      endedAt: "2026-01-01T16:59:00.000Z",
    });
    for (const result of [
      first,
      first,
      // Two minutes later, but already tomorrow in Vietnam. Private rooms count as well.
      match([player(b, 1), player(a, 2, { kills: 4 })], {
        ...{ endedAt: "2026-01-01T17:01:00.000Z", rated: false },
      }),
      match([player(b, 1), player(a, 2, { kills: 100, left: true })]),
    ])
      expect((await report(result)).status).toBe(204);
    expect(await totals(a)).toEqual({ matches: 2, wins: 1, kills: 11, days: 2 });
  });

  it("lets people wear what they have earned, and tells the game server", async () => {
    const me = await guest("An");
    const dress = (look: unknown) => call<SignedIn>("PUT", "/me/look", look, me.access);
    expect(me.account.look).toEqual(PLAIN_LOOK);
    expect((await dress({ ...PLAIN_LOOK, model: "cat" })).body.account.look.model).toBe("cat");
    const look = { ...PLAIN_LOOK, model: "dino", pattern: "dots" };
    expect((await dress(look)).status).toBe(403);
    await report(match([player(me, 1), player(null, 2)]));
    const { status, body } = await dress(look);
    expect([status, body.account.look]).toEqual([200, look]);
    expect(decodeJwt(body.access).look).toEqual(look);
    expect((await dress({ ...look, boom: "confetti" })).status).toBe(403);
    for (const bad of [
      { ...look, pattern: "gold" },
      { pattern: "dots" },
      { ...look, model: "bus" },
      { ...look, size: 2 },
    ])
      expect((await dress(bad)).status).toBe(400);
    expect((await call("PUT", "/me/look", look)).status).toBe(401);
    expect((await call<Account>("GET", "/me", undefined, me.access)).body.look).toEqual(look);
  });

  it("keeps a match readable when an account in it is gone", async () => {
    const [a, b] = [await guest("An"), await guest("Bình")];
    await report(match([player(a, 1), player(b, 2)]));
    await db.user.delete({ where: { id: b.account.id } });
    await report(match([player(a, 1), player(b, 2)]));
    const { body } = await call<HistoryPage>("GET", `/players/${a.account.id}/matches`);
    expect(body.matches.map((m) => m.players[1])).toEqual([
      expect.objectContaining({ userId: null, name: "Bình" }),
      expect.objectContaining({ userId: null, name: "Bình" }),
    ]);
    expect((await call("GET", `/players/${b.account.id}`)).status).toBe(404);
  });

  it("takes results only from the game server and only well-formed", async () => {
    const a = await guest("An");
    const good = match([player(a, 1)]);
    expect((await report(good, a.access)).status).toBe(401);
    expect((await call("POST", "/internal/matches", good)).status).toBe(401);
    for (const bad of [
      { ...good, id: "1" },
      { ...good, control: "fly" },
      { ...good, players: [] },
      { ...good, players: [{ ...player(a, 1), kills: -1 }] },
      { ...good, players: [{ ...player(a, 1), color: "url(evil)" }] },
      { ...good, players: [{ ...player(a, 1), admin: true }] },
    ])
      expect((await report(bad)).status).toBe(400);
    expect(await db.match.count()).toBe(0);
  });
});

it("is healthy, and open to the game's page only", async () => {
  expect((await call("GET", "/health")).body).toEqual({ ok: true });
  const from = async (origin: string) =>
    (await fetch(`${url}/health`, { headers: { origin } })).headers.get(
      "access-control-allow-origin",
    );
  expect(await from("http://game.test")).toBe("http://game.test");
  expect(await from("http://evil.test")).not.toBe("http://evil.test");
});
