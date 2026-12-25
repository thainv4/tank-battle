import { byId } from "./dom.ts";

const SCREENS = ["menu", "online", "lobby", "ranking", "profile", "game"] as const;
export type Screen = (typeof SCREENS)[number];

/** The one on the page now, as index.html or `showScreen` has it. */
export function currentScreen(): Screen {
  return SCREENS.find((id) => !byId(id).hidden) ?? "menu";
}

/** Show one of the page's sections and hide the others. */
export function showScreen(screen: Screen): void {
  for (const id of SCREENS) byId(id).hidden = id !== screen;
  document.documentElement.dataset.screen = screen; // for style.css
  scrollTo(0, 0);
}
