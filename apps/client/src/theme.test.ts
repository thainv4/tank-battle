/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import html from "../index.html?raw";
import {
  ART,
  BACKDROP,
  CANYON,
  COUNTDOWN,
  CONFETTI,
  ISLAND,
  JUNGLE,
  LANTERN,
  PLAYERS,
  SCENERY,
  SNOW,
  UI,
} from "./theme.ts";

// Vitest turns a `?raw` CSS import into an empty string, so read the file itself.
const css = readFileSync(new URL("style.css", import.meta.url), "utf8");
const HEX = /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi;
const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

const rootEnd = css.indexOf("}") + 1;
const rootBlock = css.slice(0, rootEnd);
/** Declaration values only: selectors such as `#feed` look like hex colours too. */
const cssValues = [...css.slice(rootEnd).matchAll(/[\w-]+\s*:\s*([^;{}]+);/g)].map((m) => m[1]);

const groups: Record<string, string | readonly string[]>[] = [UI, ART, SCENERY, BACKDROP, PLAYERS];
const palette = new Set(
  groups
    .flatMap((group) => Object.values(group).flat())
    .concat(COUNTDOWN, CONFETTI)
    .map((c) => c.toLowerCase()),
);

const sources = import.meta.glob<string>(["./**/*.ts", "!./**/*.test.ts", "!./theme.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
});

describe("theme", () => {
  it("mirrors every UI colour in style.css :root", () => {
    for (const [name, value] of Object.entries(UI))
      expect(rootBlock, `--${kebab(name)}`).toContain(`--${kebab(name)}: ${value};`);
  });

  it("has no colour in :root that theme.ts does not know", () => {
    const declared = [...rootBlock.matchAll(/--([\w-]+):\s*(#[0-9a-f]+);/gi)];
    const known = new Set([UI, JUNGLE.ui].flatMap((group) => Object.keys(group).map(kebab)));
    for (const [, name] of declared) expect(known, `--${name ?? ""}`).toContain(name);
  });

  it("keeps hex colours out of style.css rules", () => {
    expect(cssValues.flatMap((v) => v?.match(HEX) ?? [])).toEqual([]);
  });

  it("uses only palette colours in index.html", () => {
    const used = [...html.matchAll(/(?<!href)="(#[0-9a-f]{3,6})"/gi)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(0);
    for (const c of used) expect(palette, c).toContain(c?.toLowerCase());
    expect(html).toContain(`name="theme-color" content="${UI.sky}"`);
  });

  it("starts with the colours of the first map", () => {
    for (const [name, value] of Object.entries(JUNGLE.ui))
      expect(rootBlock).toContain(`--${kebab(name)}: ${value};`);
  });

  it("keeps hex colours out of client code", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(10);
    for (const [path, text] of Object.entries(sources))
      expect(text.match(/["'`]#(?:[0-9a-f]{6}|[0-9a-f]{3})["'`]/gi), path).toBeNull();
  });
});

describe.each(Object.entries({ JUNGLE, ISLAND, SNOW, CANYON, LANTERN }))("map %s", (_, colors) => {
  const { ui, ...art } = colors;

  it("has colours that can be made lighter and darker", () => {
    // `tone` and `ramp` take #rrggbb apart; anything see-through is drawn as it is.
    for (const color of Object.values<string | readonly string[]>(art).flat())
      expect(color).toMatch(/^(#[0-9a-f]{6}|rgba\(\d+,\d+,\d+,\.\d+\))$/);
  });

  it("has words that are easy to read", () => {
    // 4.5 is what WCAG asks of small text; the panels do better, as they are read in a hurry.
    expect(contrast(UI.white, ui.panel)).toBeGreaterThan(7);
    expect(contrast(ui.accent, ui.panel)).toBeGreaterThan(4.5);
    expect(contrast(ui.onAccent, ui.accent)).toBeGreaterThan(7);
  });
});

/** How much two colours differ in brightness, from 1 to 21, as WCAG counts it. */
function contrast(a: string, b: string): number {
  const light = (color: string) => {
    const full = color.length === 4 ? color.replace(/[0-9a-f]/gi, "$&$&") : color;
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
      const c = parseInt(full.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [low = 0, high = 0] = [light(a), light(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}
