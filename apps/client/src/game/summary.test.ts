import { createMatch } from "@tank/core";
import { expect, test } from "vitest";
import { DEFAULTS, toGameConfig } from "../settings.ts";
import { formatTime, summarize } from "./summary.ts";

test("formatTime never shows 60 seconds", () => {
  expect([0, 9.94, 59.99, 60, 75.25].map(formatTime)).toEqual([
    "00:00.0",
    "00:09.9",
    "00:59.9",
    "01:00.0",
    "01:15.2",
  ]);
});

test("with flags the score decides, whoever is alive", () => {
  const { game: state } = createMatch(toGameConfig({ ...DEFAULTS, format: "ctf" }), 1, 1);
  const { ctf } = state;
  if (!ctf) throw new Error("no flags");
  const match = { wins: { B: 1 }, target: 1 };
  expect(summarize(state, match, "timeout", null).title).toBe("Hết giờ, hòa!");
  ctf.score = { A: 1, B: 3 };
  for (const t of state.tanks) t.alive = t.side === "A";
  const { title, detail } = summarize(state, match, "win", "B");
  expect(title).toBe("Đội Vuông thắng!");
  expect(detail).toMatch(/^Tỉ số 1 – 3 · .+ và .+$/);
});

test("result texts for win, champion, draw and timeout", () => {
  const match = createMatch(toGameConfig({ ...DEFAULTS, mode: "solo", bots: 1 }), 1, 1);
  const state = match.game;
  const [me, bot] = state.tanks;
  if (!me || !bot) throw new Error("expected two tanks");
  expect(summarize(state, match, "timeout", null)).toEqual({
    title: "Hết giờ, hòa!",
    detail: `Bạn, ${bot.name} còn sống`,
    color: null,
  });
  bot.alive = false;
  me.kills = 1;
  expect(summarize(state, match, "win", null).title).toBe("Bạn thắng!");
  match.wins.p1 = 1;
  expect(summarize(state, match, "win", "p1")).toMatchObject({
    title: "Bạn vô địch!",
    detail: "Thắng 1 ván, chạm mốc 1",
  });
  me.alive = false;
  expect(summarize(state, match, "draw", null)).toMatchObject({
    title: "Hòa, tất cả cùng nổ!",
    detail: "Nhiều mạng nhất: Bạn (1)",
  });
});

test("a team wins together", () => {
  const settings = { ...DEFAULTS, mode: "solo" as const, format: "teams" as const };
  const match = createMatch(toGameConfig(settings), 1, 1);
  const crew = match.game.tanks.filter((t) => t.side === "A");
  for (const t of match.game.tanks) t.alive = t === crew[1];
  for (const t of crew) t.kills = 1;
  const { title, detail } = summarize(match.game, match, "win", null);
  expect(title).toBe("Đội Tam Giác thắng!");
  expect(detail).toBe(`Bạn và ${crew[1]?.name ?? ""} hạ 2 xe trong 00:00.0`);
  match.wins.A = 1;
  expect(summarize(match.game, match, "win", "A").title).toBe("Đội Tam Giác vô địch!");
});
