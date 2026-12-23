import { describe, expect, it } from "vitest";
import { ARRIVAL_CUE, spotlight } from "./spotlight.ts";

const view = (phase: "count" | "play" | "over", time = 0, localIds = ["p1"]) => ({
  phase,
  localIds,
  state: { time },
});

describe("spotlight", () => {
  it("is fully on during the countdown", () => {
    expect(spotlight(view("count"))).toEqual({ dim: 1, cue: 1 });
  });

  it("carries on without a jump when play starts, fades, and is gone soon after", () => {
    expect(spotlight(view("play", 0))).toEqual({ dim: 1, cue: 1 });
    const cues = [0.3, 0.6, 0.9, 1.2].map((t) => spotlight(view("play", t)).cue);
    expect(cues).toEqual(cues.toSorted((a, b) => b - a));
    expect(spotlight(view("play", 2))).toEqual({ dim: 0, cue: 0 });
  });

  it("leaves no circle around the tank during play, where that means a power-up", () => {
    expect(spotlight(view("play", 0.15)).dim).toBeCloseTo(0.5);
    expect(spotlight(view("play", 0.3))).toEqual({ dim: 0, cue: 1 });
  });

  it("stays off when nobody at this device drives, and once the round is over", () => {
    expect(spotlight(view("count", 0, []))).toEqual({ dim: 0, cue: 0 });
    expect(spotlight(view("over", 0.1))).toEqual({ dim: 0, cue: 0 });
  });

  it("points at a tank that comes back without dimming the fight", () => {
    expect(spotlight(view("play", 40), 0.1)).toEqual({ dim: 0, cue: 1 });
    expect(spotlight(view("play", 40), ARRIVAL_CUE)).toEqual({ dim: 0, cue: 0 });
  });
});
