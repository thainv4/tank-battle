import { createMatch, noBuffs, stepMatch, type GameConfig, type Tank } from "@tank/core";
import { expect, test } from "vitest";
import type { SessionEvent } from "../game/session.ts";
import { CUES, cuesFor } from "./cues.ts";
import { engineOf } from "./engine.ts";
import { notesAt, SONGS, STEPS, tensionOf, type Song } from "./music.ts";

const config: GameConfig = {
  ...{ rules: "arcade", mode: "ffa", control: "spin", map: "open", difficulty: "normal" },
  ...{ items: true, bots: 3, humans: [{ id: "p1", name: "P1", color: "red" }] },
};
function scene(over: Partial<GameConfig> = {}, localIds = ["p1"]) {
  const match = createMatch({ ...config, ...over }, 0, 1);
  while (match.phase === "count") stepMatch(match);
  const [me, foe, other] = match.game.tanks as [Tank, Tank, Tank];
  return { state: match.game, phase: match.phase, localIds, me, foe, other };
}
const ids = (events: SessionEvent[], s: Parameters<typeof cuesFor>[1]) =>
  cuesFor(events, s).map((c) => c.id);
const at = { x: 100, y: 100 };

test("every sound can be played: positive pitches, volumes and lengths", () => {
  for (const [id, voices] of Object.entries(CUES)) {
    expect(voices.length, id).toBeGreaterThan(0);
    for (const v of voices)
      expect(Math.min(v.from, v.to, v.time, v.volume, v.delay + 1), id).toBeGreaterThan(0);
  }
});

test("a stolen flag sounds different to its owners and to the thieves", () => {
  const s = scene({ mode: "ctf" });
  const [own, other] = s.me.side === "A" ? (["A", "B"] as const) : (["B", "A"] as const);
  const event = (type: "flagTaken" | "flagCaptured", side: "A" | "B"): SessionEvent => ({
    ...{ type, side, tank: s.foe.id },
    ...at,
  });
  expect(ids([event("flagTaken", own)], s)).toEqual(["flagStolen"]);
  expect(ids([event("flagTaken", other)], s)).toEqual(["flagTaken"]);
  expect(ids([event("flagCaptured", own)], s)).toEqual(["flagLost"]);
  expect(ids([event("flagCaptured", other)], s)).toEqual(["flagCaptured"]);
  expect(ids([{ type: "flagReturned", side: own, tank: null, ...at }], s)).toEqual([
    "flagReturned",
  ]);
});

test("one's own end, one's own hits and the fights of others sound different", () => {
  const s = scene();
  const kill = (tank: string, by: string): SessionEvent => ({
    ...{ type: "tankKilled", tank, by, cause: "bullet" },
    ...at,
  });
  expect(ids([kill("p1", s.foe.id)], s)).toEqual(["ownDeath"]);
  expect(ids([kill(s.foe.id, "p1")], s)).toEqual(["explosion", "hit"]);
  expect(ids([kill(s.foe.id, s.other.id)], s)).toEqual(["explosion"]);
});

test("boxes: one's own is named, a foe's reversal is a warning, the rest is just a blip", () => {
  const s = scene();
  const take = (tank: string, powerup: "reverse" | "shield"): SessionEvent => ({
    ...{ type: "pickupTaken", tank, powerup },
    ...at,
  });
  expect(ids([take("p1", "shield")], s)).toEqual(["pickup:shield"]);
  expect(ids([take(s.foe.id, "shield")], s)).toEqual(["taken"]);
  expect(ids([take(s.foe.id, "reverse")], s)).toEqual(["cursed"]);
  s.foe.side = s.me.side;
  expect(ids([take(s.foe.id, "reverse")], s)).toEqual(["taken"]);
});

test("the end of a round is happy or sad, and that of a match has one tune only", () => {
  const s = scene();
  const over = (winner: string | null, outcome: "win" | "draw" = "win"): SessionEvent => ({
    ...{ type: "roundOver", outcome, winner },
  });
  expect(ids([over("p1")], s)).toEqual(["roundWon"]);
  expect(ids([over(s.foe.id)], s)).toEqual(["roundLost"]);
  expect(ids([over(null, "draw")], s)).toEqual(["draw"]);
  expect(ids([over("p1"), { type: "matchOver", winner: "p1" }], s)).toEqual(["champion"]);
  expect(ids([over(s.foe.id)], { ...s, localIds: [] })).toEqual(["roundWon"]);
});

test("a ghost's refused box is only heard by its owner", () => {
  const s = scene();
  expect(ids([{ type: "dropRefused", tank: "p1" }], s)).toEqual(["refused"]);
  expect(ids([{ type: "dropRefused", tank: s.foe.id }], s)).toEqual([]);
});

test("sounds come from where things happen, and are quieter far away", () => {
  const s = scene();
  Object.assign(s.me, { x: 40, y: 40 });
  const shot = (tank: string, x: number) => cuesFor([{ type: "shoot", tank, x, y: 40 }], s)[0];
  const [own, near, far] = [shot("p1", 40), shot(s.foe.id, 100), shot(s.foe.id, 840)];
  expect(own?.gain).toBe(1);
  expect(near?.gain).toBeLessThan(1);
  expect(far?.gain).toBeLessThan(near?.gain ?? 0);
  expect(near?.pan).toBeLessThan(0);
  expect(far?.pan).toBeGreaterThan(0);
});

test("a scatter shot has a sound of its own", () => {
  const s = scene();
  s.me.buffs.scatter = 3;
  expect(ids([{ type: "shoot", tank: "p1", ...at }], s)).toEqual(["scatter"]);
});

test("songs fill whole bars, and more is played the tenser it gets", () => {
  for (const song of Object.values<Song>(SONGS)) {
    const steps = song.chords.length * STEPS;
    for (const { pattern } of song.tracks) {
      expect(pattern).toMatch(/^[.x0-5]+$/);
      expect(steps % pattern.length).toBe(0);
    }
    const count = (tension: number) => {
      const notes = Array.from({ length: steps }, (_, i) => notesAt(song, i, tension)).flat();
      expect(notes.every((v) => v.from > 20 && v.from < 10_000)).toBe(true);
      return notes.length;
    };
    const counts = [0, 1, 2, 3].map(count);
    expect(counts).toEqual(counts.toSorted((a, b) => a - b));
    expect(counts[0]).toBeGreaterThan(0);
  }
});

test("tension rises when the arena shrinks, when two are left, and with the waves", () => {
  const s = scene();
  expect(tensionOf({ ...s, phase: "count" })).toBe(0);
  expect(tensionOf(s)).toBe(1);
  s.state.time = 22;
  expect(tensionOf(s)).toBe(2);
  for (const t of s.state.tanks.slice(2)) t.alive = false;
  expect(tensionOf(s)).toBe(3);
  expect(tensionOf(scene({ bots: 1 }))).toBe(1);
  const run = scene({ mode: "survival", bots: 0 });
  if (run.state.survival) run.state.survival.wave = 8;
  expect(tensionOf(run)).toBe(3);
  const flags = scene({ mode: "ctf" });
  expect(tensionOf(flags)).toBe(1);
  if (flags.state.ctf) flags.state.ctf.flags.A.carrier = flags.foe.id;
  expect(tensionOf(flags)).toBe(2);
  flags.state.time = 170;
  expect(tensionOf(flags)).toBe(3);
});

test("the engine is louder on the move, higher with a boost, and dies with the tank", () => {
  const t = { alive: true, moving: false, buffs: noBuffs() };
  const idle = engineOf(t);
  const drive = engineOf({ ...t, moving: true });
  expect(drive.volume).toBeGreaterThan(idle.volume);
  expect(engineOf({ ...t, moving: true, buffs: { ...t.buffs, speed: 2 } }).hz).toBeGreaterThan(
    drive.hz,
  );
  expect(engineOf({ ...t, alive: false }).volume).toBe(0);
  expect(engineOf(null).volume).toBe(0);
});
