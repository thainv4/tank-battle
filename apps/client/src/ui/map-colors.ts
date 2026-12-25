import type { MapColors } from "../render/maps/types.ts";

/** Dress the menu and the match in the colours of a map; style.css does the rest. */
export function wearMap({ ui }: Pick<MapColors, "ui">): void {
  const { style } = document.documentElement;
  style.setProperty("--panel", ui.panel);
  style.setProperty("--accent", ui.accent);
  style.setProperty("--on-accent", ui.onAccent);
}
