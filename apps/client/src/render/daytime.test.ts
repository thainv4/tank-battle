import { expect, test } from "vitest";
import { DAYTIMES, daylightOf, pickDaytime, type Daytime } from "./daytime.ts";
import { MAPS } from "./maps/index.ts";
import { rgb } from "./maps/tones.ts";

test("every time of day comes up equally often, and never twice in a row", () => {
  const picks = (last: Daytime | null, n: number) =>
    Array.from({ length: n }, (_, i) => pickDaytime(last, i / n));
  expect(picks(null, 4)).toEqual([...DAYTIMES]);
  for (const last of DAYTIMES)
    expect(picks(last, 3)).toEqual(DAYTIMES.filter((time) => time !== last));
});

test("noon is the brightest and night the darkest, but not too dark to play", () => {
  for (const art of Object.values(MAPS)) {
    const of = (time: Daytime) => {
      const [r, g, b] = rgb(daylightOf(art, time).sky);
      return (r + g + b) / 3;
    };
    if (art.night) {
      expect(new Set(DAYTIMES.map(of)).size).toBe(1);
      continue;
    }
    expect(of("noon")).toBeGreaterThan(of("morning"));
    expect(of("morning")).toBeGreaterThan(of("evening"));
    expect(of("evening")).toBeGreaterThan(of("night"));
    expect(of("night")).toBeGreaterThan(80);
  }
});
