import { TANK_COLORS as COLORS } from "@tank/core";
import { describe, expect, it } from "vitest";
import { ART, PLAYERS, UI } from "../theme.ts";
import { trimFor, colorDistance, luminance, readableOn, rgb } from "./color.ts";

const TANK_COLORS = COLORS.map((c) => c.color);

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
    const light = ["gold", "pink", "green", "lime", "sky", "orange", "teal"];
    const dark = new Set<string>(COLORS.filter((c) => light.includes(c.id)).map((c) => c.color));
    for (const c of TANK_COLORS) expect(readableOn(c), c).toBe(dark.has(c) ? UI.ink : UI.white);
  });
  it("gives every tank colour a name that can be read", () => {
    // Large bold text needs 3:1.
    for (const c of TANK_COLORS) {
      const [low = 0, high = 0] = [luminance(c), luminance(readableOn(c))].sort((x, y) => x - y);
      expect((high + 0.05) / (low + 0.05), c).toBeGreaterThan(3);
    }
  });
  it("picks dark text on light colours and white on dark ones", () => {
    expect(readableOn("#ffffff")).toBe(UI.ink);
    expect(readableOn("#fff59d")).toBe(UI.ink);
    expect(readableOn("#1b1b1b")).toBe(UI.white);
    expect(readableOn(UI.ink)).toBe(UI.white);
  });
});

describe("trimFor", () => {
  it("swaps the trim only on a body close to its colour", () => {
    const swapped = TANK_COLORS.filter((c) => trimFor(c) === ART.trimAlt);
    expect(swapped).toEqual([PLAYERS.p1]);
    expect(trimFor(ART.trim)).toBe(ART.trimAlt);
  });
  it("measures distance in RGB", () => {
    expect(colorDistance("#000", "#000")).toBe(0);
    expect(colorDistance("#000", "#fff")).toBeCloseTo(441.67, 1);
  });
});
