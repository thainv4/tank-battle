import { byId } from "./dom.ts";

const SCREENS = ["menu", "online", "lobby", "ranking", "profile", "daily", "game"] as const;
export type Screen = (typeof SCREENS)[number];

/** Show one of the page's sections and hide the others. */
export function showScreen(screen: Screen): void {
  for (const id of SCREENS) byId(id).hidden = id !== screen;
  document.documentElement.dataset.screen = screen; // for style.css
  scrollTo(0, 0);
}
