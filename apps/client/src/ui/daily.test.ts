import { createMatch, type GameConfig } from "@tank/core";
import { expect, test, vi } from "vitest";
import type { Session } from "../game/session.ts";
import type { AccountClient } from "../net/account.ts";
import { DailyPage } from "./daily.ts";

const config: GameConfig = {
  ...{ rules: "arcade", control: "spin", map: "open", difficulty: "normal", items: false },
  ...{ bots: 1, humans: [{ id: "p1", name: "P1", color: "red" }] },
};

test("a run that is on its way is not sent again, and a late answer keeps the next run", async () => {
  // Stands in for every element of the page.
  const node = { addEventListener: () => undefined, replaceChildren: () => undefined };
  vi.stubGlobal("document", { getElementById: () => node });
  vi.stubGlobal("scrollTo", () => undefined);
  const answers: ((verdict: unknown) => void)[] = [];
  const submitDaily = vi.fn(() => new Promise((done) => answers.push(done)));
  const onVerdict = vi.fn();
  const accounts = {
    daily: () => Promise.reject(new Error("offline")),
    dailyBoard: () => Promise.resolve({ rows: [] }),
    current: () => Promise.resolve(null),
    submitDaily,
  } as unknown as AccountClient;
  const page = new DailyPage({ accounts, onVerdict, onStart: vi.fn(), onExit: vi.fn() });
  // The challenge itself is not of interest here.
  Object.assign(page, { challenge: { day: "2026-12-22" } });
  const match = createMatch(config, 0, 1);
  const session = { state: match.game, record: { seed: 1, inputs: [] } } as unknown as Session;
  const score = { points: 9, wins: 3, kills: 3, ticks: 100 };
  const verdict = { score, best: score, rank: 1, attemptsLeft: 0 };

  page.finish(session);
  await page.submit();
  expect(submitDaily).toHaveBeenCalledTimes(1);

  page.finish(session);
  expect(submitDaily).toHaveBeenCalledTimes(2);
  answers[0]?.(verdict);
  await vi.waitFor(() => {
    expect(page.waiting).toBe(true);
  });
  expect(onVerdict.mock.calls.map((c) => c[1] as string)).toEqual(["sending", "sending"]);
  answers[1]?.(verdict);
  await vi.waitFor(() => {
    expect(page.waiting).toBe(false);
  });
  expect(onVerdict).toHaveBeenLastCalledWith(expect.stringContaining("9"), "done");
  vi.unstubAllGlobals();
});
