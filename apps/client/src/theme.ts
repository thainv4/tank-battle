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

/** Marks on the ground that every map shares. */
export const SCENERY = {
  track: "rgba(40,24,40,.2)",
  scorch: "rgba(40,28,36,.28)",
  scorchCore: "rgba(30,20,28,.42)",
  /** Darkens the corners of the screen, so that the arena stands out. */
  vignette: "rgba(10,10,40,.34)",
  cloud: "rgba(16,24,60,1)",
  /** The parts of scenery that look the same everywhere. */
  trunk: "#5b3a22",
  moss: "#5c9a40",
  mossHi: "#8fc255",
  mossDark: "#4c8638",
  statue: "#9aa392",
  statueBase: "#8c9484",
  carving: "#3a4338",
  nail: "#3b2219",
} as const;

/** What each map is painted with. Ramps go from the darkest to the lightest. */
export const JUNGLE = {
  /** Shadows thrown on the ground. */
  shade: "rgba(12,38,42,.46)",
  /** Water where the arena has fallen away: deep, light and the line along its edge. */
  water: ["#0d3b3a", "#15605a", "#3f9f86"],
  /** What flies off a brick wall: dust and splinters. */
  dust: "#c3a877",
  chip: "#b9803f",
  grass: ["#3f7f3c", "#5b9b45", "#7fb552"],
  dirt: ["#a98753", "#c7a86d"],
  forest: ["#1f5236", "#2f6d3c", "#3f7f3f"],
  pond: ["#176a70", "#2b9a94", "#63c9b1"],
  bank: "#c2a56b",
  tufts: ["#a3cf62", "#3a7434"],
  petals: ["#fff3f8", "#ffb3d2"],
  pollen: "#ffd24a",
  slab: "#9aa189",
  slabCrack: "#70785f",
  slabShade: "rgba(50,60,50,.4)",
  pebble: "rgba(70,60,40,.45)",
  stone: "#9aa197",
  stoneCrack: "#6c736b",
  post: "#a9b0a2",
  postTop: "#8b9484",
  crate: "#c98d4b",
  trees: ["#3f8a3c", "#5a9a36", "#2f7d52"],
  fern: "#4fa047",
  rock: "#8d9788",
  lily: ["#2c7d4a", "#5cb365"],
  lotus: "#ff9ec6",
  leaves: ["#efb63f", "#b9d85a"],
} as const;

/** The backdrop behind the menu and the podium. */
export const BACKDROP = { sunHalo: "#ffe672", hill: "#8fdd55", hillDark: "#6cc93f" } as const;

/** The two sides of a team game; always shown together with their symbols. */
export const TEAM_COLORS = { A: "#2f7dff", B: UI.red } as const;

/** Tank colours of the human players. */
export const PLAYERS = { p1: ART.gold, p2: "#ff8fd0" } as const;

/** Countdown digits 1, 2, 3. */
export const COUNTDOWN = [UI.org, UI.sun, "#6fe07a"] as const;

export const CONFETTI = [ART.gold, UI.red, "#3f8cff", "#22c98b", "#a65cf0"] as const;
