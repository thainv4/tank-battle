import { expect, test } from "vitest";
import type { SessionEvent } from "./session.ts";
import { Showcase } from "./showcase.ts";

test("bots fight by themselves, without a countdown, and the next round begins alone", () => {
  const show = new Showcase("mixed", 5);
  expect(show.start()).toContainEqual({ type: "roundStarted" });
  expect(show.session.phase).toBe("play");
  expect(show.session.localIds).toEqual([]);
  expect(show.session.state.tanks.every((t) => t.botId)).toBe(true);
  const events: SessionEvent[] = [];
  for (let i = 0; i < 1e5 && show.session.match.round < 2; i++) events.push(...show.advance(0.1));
  expect(events.map((e) => e.type)).toContain("roundOver");
  expect(events.filter((e) => e.type === "roundStarted")).toHaveLength(1);
  expect(show.session.phase).toBe("play");
});
