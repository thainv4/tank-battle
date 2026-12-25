import { byId } from "./dom.ts";

const SCREENS = ["menu", "online", "lobby", "ranking", "profile", "game"] as const;
export type Screen = (typeof SCREENS)[number];

const watchers: ((screen: Screen) => void)[] = [];

/** Be told whenever a screen is shown, also when it is the same one again. */
export function onScreen(watcher: (screen: Screen) => void): void {
  watchers.push(watcher);
}

/** Show one of the page's sections and hide the others. */
export function showScreen(screen: Screen): void {
  for (const id of SCREENS) byId(id).hidden = id !== screen;
  document.documentElement.dataset.screen = screen; // for style.css
  scrollTo(0, 0);
  for (const watcher of watchers) watcher(screen);
}
