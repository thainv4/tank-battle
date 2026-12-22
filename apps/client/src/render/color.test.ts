import { BOTS } from "@tank/core";
import { describe, expect, it } from "vitest";
import { ART, PLAYERS, UI } from "../theme.ts";
import { antennaFor, colorDistance, luminance, readableOn, rgb } from "./color.ts";

const TANK_COLORS = [...BOTS.map((b) => b.color), PLAYERS.p1, PLAYERS.p2];

describe("rgb", () => {
  it("reads long and short hex", () => {
    expect(rgb("#25324d")).toEqual([0x25, 0x32, 0x4d]);
    expect(rgb("#FFF")).toEqual([255, 255, 255]);
  });
  it("rejects anything else", () => {
    expect(() => rgb("red")).toThrow();
    expect(() => rgb("#12345")).toThrow();
  });
});

describe("luminance", () => {
  it("spans black to white", () => {
    expect(luminance("#000")).toBe(0);
    expect(luminance("#fff")).toBeCloseTo(1);
    expect(luminance(UI.ink)).toBeLessThan(0.05);
  });
});

describe("readableOn", () => {
  it("keeps the name tags of today's tanks as they were", () => {
    // Before readableOn, a hand-kept list said which tank colours take dark text.
    const dark = new Set(["#ffc815", "#ff8a3c", "#12c2c9", "#ff8fd0"]);
    for (const c of TANK_COLORS) expect(readableOn(c), c).toBe(dark.has(c) ? UI.ink : UI.white);
  });
  it("picks dark text on light colours and white on dark ones", () => {
    expect(readableOn("#ffffff")).toBe(UI.ink);
    expect(readableOn("#fff59d")).toBe(UI.ink);
    expect(readableOn("#1b1b1b")).toBe(UI.white);
    expect(readableOn(UI.ink)).toBe(UI.white);
  });
});

describe("antennaFor", () => {
  it("swaps the antenna only on a body close to its colour", () => {
    const swapped = TANK_COLORS.filter((c) => antennaFor(c) === ART.antennaAlt);
    expect(swapped).toEqual(["#ff4d5e"]);
    expect(antennaFor(ART.antenna)).toBe(ART.antennaAlt);
  });
  it("measures distance in RGB", () => {
    expect(colorDistance("#000", "#000")).toBe(0);
    expect(colorDistance("#000", "#fff")).toBeCloseTo(441.67, 1);
  });
});
