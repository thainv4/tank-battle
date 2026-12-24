/**
 * Every colour the client uses, in one place. Bot and power-up colours are game data and
 * live in `@tank/core` (data/bots.ts, data/powerups.ts); draw those from there.
 *
 * `UI` is mirrored in style.css `:root` as custom properties (`sun2` → `--sun2`,
 * `woodHi` → `--wood-hi`). theme.test.ts fails when the two drift apart, and when a hex
 * colour appears anywhere in the client outside this file and that `:root` block.
 */

/** Interface colours: panels, buttons, text. */
export const UI = {
  ink: "#25324d",
  mut: "#4d5b78",
  white: "#fff",
  sky: "#63cbff",
  card: "#fff",
  edge: "#c9dcec",
  sun: "#ffd23c",
  sun2: "#e09a00",
  red: "#ff4d5e",
  red2: "#c4203a",
  org: "#ff7a45",
  org2: "#cf4a1c",
  wood: "#f0a55b",
  wood2: "#a65f2a",
  woodHi: "#ffd9a3",
  grass: "#cdf27c",
  me: "#fff0b0",
  champ: "#fff7d1",
} as const;

/** Colours of things drawn on the canvas (and their pictures in the HTML). */
export const ART = {
  outline: UI.ink,
  white: UI.white,
  /** Stars, missile exhaust. */
  gold: "#ffc815",
  /** Muzzle flash, explosion core, the sun. */
  flash: "#ffe14a",
  /** Flame edges and explosion sparks. */
  flame: "#ff7a2f",
  fuse: "#ffd257",
  burst: "#ff5b4d",
  /** Light tracks, under the friendlier animals. */
  belt: "#8592b0",
  beltLine: "#dbe3f1",
  blush: "#ff9dba",
  nose: "#ff6f97",
  /** Side skirts and muzzle of every tank. */
  armour: "#c3cde0",
  exhaust: "#8592b0",
  headLight: "#fff3a0",
  tailLight: UI.red,
  /** Hatch, nose and gun collar. */
  trim: "#ffc815",
  /** Trim on tanks whose body is too close to `trim`. */
  trimAlt: "#e3ebf8",
  tread: "#59627f",
  treadLine: "#a9b2cc",
  /** Mine spikes, bullet clashes. */
  steel: "#98a2bd",
  mineArmed: UI.red,
  mineIdle: "#8c2a3a",
  shieldGlow: "rgba(127,212,255,.28)",
  /** The plate under the player's own tank, and the dark around it when a round begins. */
  ownPlate: "rgba(255,255,255,.55)",
  dimmed: "rgba(37,50,77,.55)",
} as const;

/** The arena floor, brick and steel walls and the backdrop behind the page. */
export const SCENERY = {
  grass: UI.grass,
  grassDark: "#bfea69",
  tuft: "#8fcc3f",
  petals: [UI.white, "#ffd0e4", "#fff3a0"],
  pollen: "#ffb800",
  brick: "#e0704a",
  brickDark: "#b0482b",
  brickHi: "#f59b78",
  mortar: "#ffd9c2",
  steel: "#a9b7cf",
  steelDark: "#6f7f9e",
  steelHi: "#e3ebf8",
  shadow: "rgba(28,74,26,.22)",
  track: "rgba(100,165,35,.42)",
  scorch: "rgba(122,106,74,.3)",
  scorchCore: "rgba(75,66,56,.45)",
  /** What shows where the arena has fallen away, and the cliff around the rest. */
  sky: UI.sky,
  cliff: "#8a5a33",
  sun: ART.flash,
  sunHalo: "#ffe672",
  hill: "#8fdd55",
  hillDark: "#6cc93f",
} as const;

/** The two sides of a team game; always shown together with their symbols. */
export const TEAM_COLORS = { A: "#2f7dff", B: UI.red } as const;

/** Tank colours of the human players. */
export const PLAYERS = { p1: ART.gold, p2: "#ff8fd0" } as const;

/** Countdown digits 1, 2, 3. */
export const COUNTDOWN = [UI.org, UI.sun, "#6fe07a"] as const;

export const CONFETTI = [ART.gold, UI.red, "#3f8cff", "#22c98b", "#a65cf0"] as const;
