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
    const known = new Set(Object.keys(UI).map(kebab));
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

  it("gives maps colours that can be made lighter and darker", () => {
    const maps = [JUNGLE, ISLAND, SNOW, CANYON, LANTERN].flatMap((map): string[] =>
      Object.values<string | readonly string[]>(map).flat(),
    );
    // `tone` and `ramp` take #rrggbb apart; anything see-through is drawn as it is.
    for (const color of maps) expect(color).toMatch(/^(#[0-9a-f]{6}|rgba\(\d+,\d+,\d+,\.\d+\))$/);
  });

  it("keeps hex colours out of client code", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(10);
    for (const [path, text] of Object.entries(sources))
      expect(text.match(/["'`]#(?:[0-9a-f]{6}|[0-9a-f]{3})["'`]/gi), path).toBeNull();
  });
});
