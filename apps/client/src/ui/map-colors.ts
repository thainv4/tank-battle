import type { MapColors } from "../render/maps/types.ts";

/** Dress every screen, and the bars of the browser, in the colours of a map; style.css does the rest. */
export function wearMap({ ui }: Pick<MapColors, "ui">): void {
  const { style } = document.documentElement;
  style.setProperty("--panel", ui.panel);
  style.setProperty("--accent", ui.accent);
  style.setProperty("--on-accent", ui.onAccent);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", ui.panel);
}
