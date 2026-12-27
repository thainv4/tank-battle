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
  card: "#fff",
  edge: "#c9dcec",
  red: "#ff4d5e",
  red2: "#c4203a",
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
  /** Marks of the tracks, in the picture people choose them by. */
  trackSample: "#6cc93f",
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
  /** The glass of a shield: where it shines, in the middle, at the edge. */
  dome: ["rgba(220,245,255,.4)", "rgba(110,200,255,.16)", "rgba(90,190,255,.55)"],
  /** The plate under the player's own tank, and the dark around it when a round begins. */
  ownPlate: "rgba(255,255,255,.55)",
  dimmed: "rgba(37,50,77,.55)",
} as const;

/** What burns, smokes and flies about. Lists go from the first moment to the last. */
export const BLAST = {
  fire: ["#fff6c9", "#ffd84a", "#ff9a2e", "#ee5a2a", "#8d3b3c", "#5b5060", "#6f6674"],
  smoke: ["#7d7583", "#958d99", "#aaa3ad"],
  /** From a tank on its last life. */
  soot: ["#4c4553", "#5f5867", "#77707f"],
  /** The dark line around a cloud, and around a piece of wreckage. */
  rim: "#3a2a3c",
  edge: "#2b2440",
  spark: "#ffcf6a",
  sparkHi: "#fff0b8",
  wave: "#fff6dd",
  flash: "#fff1c0",
  /** What is left of a tank besides its own colour, and of a mine. */
  metal: ["#59627f", "#c3cde0"],
  /** From the outside in. */
  muzzle: ["#ff8a2e", "#ffe27a", "#ffffff"],
  shell: ["#ffffff", "#2b2440", "#ffcf4a"],
  shade: "rgba(20,18,40,.3)",
  /** The burnt ground: in the middle, half way out, at the edge; and the streaks on it. */
  burnt: ["rgba(24,16,24,.62)", "rgba(34,22,30,.36)", "rgba(40,28,36,0)"],
  streak: "rgba(24,16,24,.3)",
} as const;

/** The light of what burns or shines. */
export const GLOW = {
  headlight: "#fff0c0",
  shell: "#ffd08a",
  missile: "#ff9a5a",
  fire: "#ffb060",
} as const;

/** Light at other times than the evening, which every map has its own colours for (`sky`). */
export const DAYLIGHT = {
  morning: { sky: "#c3cbe6", sunbeam: "#ffe9b8" },
  noon: { sky: "#f2f3ee", sunbeam: "#fff6d8" },
  night: { sky: "#56639c", sunbeam: "#8fa6e8" },
} as const;

/** Marks on the ground that every map shares. */
export const SCENERY = {
  track: "rgba(40,24,40,.2)",
  /** Darkens the corners of the screen, so that the arena stands out. */
  vignette: "rgba(10,10,40,.34)",
  cloud: "#10183c",
  /** The parts of scenery that look the same everywhere. */
  trunk: "#5b3a22",
  moss: "#5c9a40",
  mossHi: "#8fc255",
  mossDark: "#4c8638",
  statue: "#9aa392",
  statueBase: "#8c9484",
  carving: "#3a4338",
  nail: "#3b2219",
  boatEdge: "#3c2018",
  boatRim: "#f3e2b8",
  boatFloor: "#9a6238",
  boatSeat: "#d6a469",
} as const;

/**
 * What each map is painted with. `ui` colours the menu and the match around it: white and `accent`
 * are written on `panel`, `onAccent` on `accent`. style.css starts with those of the jungle. Ramps go from the darkest to the lightest. */
export const JUNGLE = {
  ui: { panel: "#12372c", accent: "#ffd24a", onAccent: "#3b2a00" },
  /** Shadows thrown on the ground. */
  shade: "rgba(12,38,42,.46)",
  /** What a low sun in the evening leaves of white in the shade, and the colour of its beams. */
  sky: "#7f8bb4",
  sunbeam: "#ffe2a0",
  rain: ["#d6efff", "#dff4ff"],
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

export const ISLAND = {
  ui: { panel: "#0b4a63", accent: "#ffcf4d", onAccent: "#3f2600" },
  shade: "rgba(96,62,40,.36)",
  sky: "#a58fb4",
  sunbeam: "#ffd9a0",
  gust: "#fffbe8",
  glitter: "#ffffff",
  water: ["#0f86a8", "#1fb0c4", "#c9fbf4"],
  dust: "#fff0c4",
  chip: "#b5723c",
  sand: ["#e6c285", "#f0d49b", "#f9e6b8"],
  worn: "#fff2cf",
  wet: "#c99f68",
  foam: "#ffffff",
  sea: ["#7fe9da", "#36cbd0", "#17a3c4", "#0f78ae", "#0c5b98"],
  reef: "#0e6a8c",
  starfish: "#f2805a",
  starfishHi: "#ffb08c",
  shell: "#e9b9a4",
  shellLine: "#c48873",
  ripple: "rgba(190,140,80,.5)",
  weed: "#8fb35a",
  grain: "#cfa877",
  stone: "#8f9fae",
  stoneHi: "rgba(255,255,255,.35)",
  coral: ["#ff8f7a", "#ffb9a4"],
  barrel: ["#d1884a", "#c27a40", "#74401f"],
  barrelEdge: "#3a1f16",
  hoop: "#5d6b78",
  lid: "#e0a566",
  lidLine: "#b5763e",
  pile: ["#b98a5c", "#6a4327"],
  rope: "#f1dfb4",
  pileTop: "#dcb27e",
  pileRing: "#c0915c",
  palmTrunk: ["#4e3018", "#a87443", "#cf9b62"],
  palmLeaf: ["#14452e", "#2c8547", "#41a552", "#8fd663"],
  coconut: ["#3f2413", "#8b5a33"],
  parasol: ["#fff6e3", "#f2503f", "#ffab2e"],
  parasolEdge: "#4b2a22",
  rock: "#93a1ad",
  seaRock: "#7f95a3",
  spray: "rgba(255,255,255,.55)",
  boats: ["#d9583b", "#f0b02e", "#3d7de0"],
  boatShade: "rgba(4,70,100,.35)",
  gull: "#ffffff",
  gullShade: "rgba(20,50,70,.18)",
} as const;

export const SNOW = {
  ui: { panel: "#1d3b63", accent: "#ffd24a", onAccent: "#3b2a00" },
  shade: "rgba(58,92,150,.36)",
  sky: "#7f93cc",
  sunbeam: "#ffd6c0",
  water: ["#1c4f86", "#2f7db4", "#d6f4ff"],
  dust: "#ffffff",
  chip: "#a6e2f7",
  snow: ["#c6d8ee", "#dfeaf6", "#f7fbff"],
  worn: "#b7cbe4",
  white: "#ffffff",
  ice: ["#6db7da", "#96d3ea", "#c9eef8"],
  drift: "rgba(140,170,215,.35)",
  weed: "#8fa9b8",
  pebble: "#7b8ea6",
  bush: "#6b7d63",
  berry: "#e0402f",
  hollow: "#aac3e2",
  stone: "#74859f",
  capShade: "#b9cfe8",
  block: ["#6cc4ea", "#3b95c8"],
  blockTop: ["#f0fdff", "#a9e6fa", "#7fd0f0"],
  blockEdge: "#2a6f9e",
  post: "#65769a",
  postCap: "#b4cbe6",
  snowman: "#9db6d6",
  coal: "#222b45",
  carrot: "#ff8a2b",
  pineTrunk: "#4b2f22",
  pine: ["#12303f", "#24604f", "#37806a"],
  pineSnow: "#f4f9ff",
  rock: "#7d8da6",
  rockCap: ["#dfeaf6", "#ffffff"],
  cabin: "#3b2219",
  logs: ["#9c613d", "#8c5434"],
  door: "#4a2a1c",
  window: "#ffd56b",
  windowBar: "#7a4328",
  chimney: "#6a5550",
  eaves: "#7f9cbd",
  roof: ["#ffffff", "#cfe0f1"],
  flake: "rgba(255,255,255,.9)",
} as const;

export const CANYON = {
  ui: { panel: "#4a1d1c", accent: "#ffb63d", onAccent: "#3b1500" },
  shade: "rgba(88,24,40,.42)",
  sky: "#a07a9c",
  sunbeam: "#ffcf90",
  storm: "#f2c58a",
  tumbleweed: ["#5d3a25", "#c49a55"],
  water: ["#3a1020", "#6b1f22", "#ff8a3c"],
  dust: "#f3cf98",
  chip: "#dcc08a",
  sand: ["#d08650", "#de9c62", "#ecb97f"],
  worn: "#f6cf98",
  streak: "#b8623c",
  cliff: ["#8f3530", "#b14b36", "#cc6a43"],
  cliffDark: "#4c1a26",
  cliffLit: "#ec9a62",
  weeds: ["#b08a3c", "#8d9a4c"],
  crack: "rgba(130,60,40,.45)",
  bone: "#fbeed2",
  boneEye: "#6b3324",
  pebble: "#c9744a",
  pebbleShade: "rgba(100,35,30,.4)",
  stone: "#c4583a",
  layers: ["#702a28", "#e08a5c"],
  stoneCrack: "#8f3a2c",
  sack: "#d3b57c",
  sackEdge: "#5d3a25",
  sackSeam: "#a8814c",
  post: "#b34f35",
  postTop: "#cd6a45",
  cactus: ["#173d33", "#3d8a58", "#8fce84"],
  bloom: ["#ff6f91", "#ffc2d1"],
  rock: "#b9543a",
  rockTop: "#d0744d",
  fern: "#b59a4b",
  wind: "rgba(255,232,190,.4)",
} as const;

export const LANTERN = {
  ui: { panel: "#2a1742", accent: "#ffb23e", onAccent: "#3d1500" },
  shade: "rgba(20,8,46,.5)",
  sky: "#9a90c4",
  sunbeam: "#ffb27a",
  rocket: "#ffe3a0",
  fireworks: ["#ffcf5a", "#ff6f9c", "#7fe3ff", "#b48cff", "#8dffb0"],
  water: ["#0b1238", "#182a63", "#ffb45e"],
  dust: "#c9b6d8",
  chip: "#c58a4a",
  /** What the night leaves of white, away from all lights. */
  dark: "#5a5590",
  paving: ["#84748f", "#9c8a9c", "#b7a4a8"],
  worn: "#cdb6ac",
  kerb: "#5a4560",
  river: ["#1d3a7a", "#2b559c", "#3f78b8"],
  slabs: ["#ffecd6", "#321e46"],
  joint: "rgba(48,30,64,.34)",
  petals: ["#ff8fb4", "#ff5d8f"],
  puddle: "rgba(60,80,150,.5)",
  puddleHi: "rgba(255,190,110,.35)",
  weed: "#7f9a5c",
  edge: "#331a24",
  /** Far from the orange of the crates: this is what does not break. */
  wall: ["#6a6078", "#b3a6bd"],
  wallBase: "#564a63",
  tile: "#9c3a3c",
  tileLine: "rgba(40,15,40,.2)",
  ridge: "#5a2b30",
  ridgeHi: "#d98a62",
  crate: "#c58a4a",
  crateInside: "#5c2f1c",
  orange: ["#d9640f", "#ff9f2e", "#ffe3a1"],
  posts: ["#e0a948", "#a5402f"],
  postRoof: "#a94e38",
  gold: "#e9b64a",
  lamps: ["#e63b2e", "#f08a24"],
  flame: "#fff3b8",
  cord: "#2c1620",
  glows: ["#ff8454", "#ffb054"],
  roofs: ["#b9613f", "#a94e38"],
  houses: ["#e9b348", "#efc05e", "#d99a3f"],
  frame: "#4a2525",
  window: "#ffcf6a",
  windowBar: "#5c2f28",
  floats: ["#ffb347", "#ff7b9c", "#ffe27a"],
  candle: "#fff6cf",
  boat: "#7a4630",
  trees: ["#d2467c", "#3f8a5c"],
  firefly: "#ffc46e",
} as const;

/** The two sides of a team game; always shown together with their symbols. */
export const TEAM_COLORS = { A: "#2f7dff", B: UI.red } as const;

/** Tank colours of the human players. */
export const PLAYERS = { p1: ART.gold, p2: "#ff8fd0" } as const;

/** Countdown digits 1, 2, 3. */
export const COUNTDOWN = ["#ff7a45", "#ffd23c", "#6fe07a"] as const;

export const CONFETTI = [ART.gold, UI.red, "#3f8cff", "#22c98b", "#a65cf0"] as const;
