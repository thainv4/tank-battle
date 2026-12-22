import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseRecord } from "@tank/core";
import { TOKEN_AUDIENCE, TOKEN_ISSUER, type MatchResult, PLAIN_LOOK } from "@tank/protocol";
import { SignJWT } from "jose";
import { afterEach, describe, expect, test } from "vitest";
import { tokenVerifier } from "./auth.ts";
import { readConfig } from "./config.ts";
import { InputQueue } from "./input-queue.ts";
import { KeyedLimiter, TokenBucket } from "./rate-limit.ts";
import { recordSaver } from "./records.ts";
import { resultReporter } from "./reporter.ts";

const GO = { move: true, fire: false, item: false };
const SHOOT = { move: false, fire: true, item: false };
const IDLE = { move: false, fire: false, item: false };

describe("InputQueue", () => {
  test("inputs take effect at their tick and stay in effect", () => {
    const q = new InputQueue();
    q.push({ seq: 1, tick: 5, input: GO }, 0);
    expect([q.take(4), q.ack]).toEqual([IDLE, 0]);
    expect([q.take(5), q.ack]).toEqual([GO, 1]);
    expect(q.take(6)).toEqual(GO);
  });

  test("a tap that arrives late in one bunch is still seen", () => {
    const q = new InputQueue();
    q.push({ seq: 1, tick: 1, input: SHOOT }, 9);
    q.push({ seq: 2, tick: 3, input: IDLE }, 9);
    expect([q.take(10), q.take(11), q.take(12)]).toEqual([SHOOT, IDLE, IDLE]);
  });

  test("replays, floods and inputs from the far future are contained", () => {
    const q = new InputQueue();
    q.push({ seq: 5, tick: 1e9, input: GO }, 100);
    q.push({ seq: 5, tick: 101, input: SHOOT }, 100);
    q.push({ seq: 4, tick: 101, input: SHOOT }, 100);
    expect(q.take(129)).toEqual(IDLE);
    expect(q.take(130)).toEqual(GO);
    for (let seq = 6; seq < 1000; seq++) q.push({ seq, tick: 0, input: SHOOT }, 130);
    for (let t = 131; t < 1131; t++) q.take(t);
    expect(q.ack).toBe(5 + 32);
  });

  test("release lets go of everything", () => {
    const q = new InputQueue();
    q.push({ seq: 1, tick: 1, input: GO }, 0);
    q.take(1);
    q.push({ seq: 2, tick: 2, input: SHOOT }, 1);
    q.release();
    expect(q.take(2)).toEqual(IDLE);
  });
});

describe("rate limits", () => {
  test("a bucket allows a burst, then a steady rate", () => {
    const b = new TokenBucket(3, 2, 0);
    expect([1, 2, 3, 4].map(() => b.take(0))).toEqual([true, true, true, false]);
    expect([b.take(500), b.take(500)]).toEqual([true, false]);
  });

  test("addresses do not share a limit, and quiet ones are forgotten", () => {
    const l = new KeyedLimiter(1);
    expect([l.take("a", 1), l.take("a", 1), l.take("b", 1)]).toEqual([true, false, true]);
    expect(l.take("c", 200_000)).toBe(true);
    expect(l.size).toBe(1);
  });
});

describe("configuration", () => {
  test("has defaults and refuses nonsense", () => {
    expect(readConfig({})).toMatchObject({ port: 2567, jwtSecret: "", apiUrl: "" });
    expect(() => readConfig({ PORT: "x" })).toThrow(/PORT/);
    expect(() => readConfig({ JWT_SECRET: "short" })).toThrow(/JWT_SECRET/);
    expect(() => readConfig({ API_INTERNAL_URL: "http://api" })).toThrow(/SERVICE_TOKEN/);
  });
});

describe("access tokens", () => {
  const secret = "s".repeat(32);
  const sign = (key: string, claims: Record<string, unknown>, expires = "5m") =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer(TOKEN_ISSUER)
      .setAudience(TOKEN_AUDIENCE)
      .setExpirationTime(expires)
      .sign(new TextEncoder().encode(key));
  const claims = { sub: "u1", name: "An", rating: 1000, look: PLAIN_LOOK };

  test("only genuine, current and complete ones count", async () => {
    const verify = tokenVerifier(secret);
    expect(await verify(await sign(secret, claims))).toEqual(claims);
    expect(await verify(await sign("x".repeat(32), claims))).toBeNull();
    expect(await verify(await sign(secret, claims, "-1m"))).toBeNull();
    expect(await verify(await sign(secret, { sub: "u1" }))).toBeNull();
    expect(await verify("garbage")).toBeNull();
    expect(await tokenVerifier("")(await sign(secret, claims))).toBeNull();
  });
});

describe("match records", () => {
  let dir = "";
  afterEach(() => rm(dir, { recursive: true, force: true }));

  test("the newest ones are kept", async () => {
    dir = await mkdtemp(join(tmpdir(), "tank-records-"));
    let second = 0;
    const save = recordSaver(join(dir, "deep"), 2, () => new Date(1000 * ++second));
    const record = {
      ...{ version: 1, target: 1, seed: 1, inputs: [], drops: [], hashEvery: 60, hashes: [] },
      ticks: 0,
      config: {
        ...({
          rules: "arcade",
          control: "spin",
          map: "open",
          difficulty: "easy",
          items: true,
        } as const),
        humans: [],
        bots: 2,
      },
    };
    for (const id of ["a", "b", "c"]) await save(id, record);
    const files = (await readdir(join(dir, "deep"))).sort();
    expect(files.map((f) => f.at(-6))).toEqual(["b", "c"]);
    const text = await readFile(join(dir, "deep", files[0] ?? ""), "utf8");
    expect(parseRecord(JSON.parse(text))).toEqual(record);
  });
});

describe("reporting results", () => {
  const result = { id: "m1" } as MatchResult;
  /** A stand-in for the account service that answers with the given statuses in turn. */
  async function withApi(statuses: number[], run: (url: string, seen: string[]) => Promise<void>) {
    const seen: string[] = [];
    const api = createServer((req, res) => {
      seen.push(`${req.method} ${req.url} ${req.headers.authorization}`);
      res.statusCode = statuses[seen.length - 1] ?? 500;
      res.end();
    });
    await new Promise<void>((done) => api.listen(0, done));
    try {
      await run(`http://localhost:${(api.address() as AddressInfo).port}/api`, seen);
    } finally {
      api.close();
    }
  }

  test("retries until it is accepted", () =>
    withApi([500, 503, 201], async (url, seen) => {
      await resultReporter(url, "tok", [1, 1, 1])(result);
      expect(seen).toEqual(Array(3).fill("POST /api/internal/matches Bearer tok"));
    }));

  test("gives up at once when the service calls the request wrong", () =>
    withApi([400], async (url, seen) => {
      await expect(resultReporter(url, "tok", [1, 1])(result)).rejects.toThrow(/HTTP 400/);
      expect(seen).toHaveLength(1);
    }));

  test("does nothing without a service", async () => {
    await expect(resultReporter("", "")(result)).resolves.toBeUndefined();
  });
});
