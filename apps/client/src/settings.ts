import type {
  ControlMode,
  Difficulty,
  GameConfig,
  GameMode,
  HumanSpec,
  MapStyle,
} from "@tank/core";
import { hasTeams, isTankColor, TEAMS } from "@tank/core";
import { TEAM_SIZE } from "@tank/protocol";
import { vi } from "./i18n/vi.ts";
import { DEFAULT_MAP, isMapId, type MapId } from "./render/maps/index.ts";
import { PLAYERS } from "./theme.ts";
import type { Option, Value } from "./ui/options.ts";

export type Mode = "solo" | "duo";
/** `auto`: as the system says. */
export type Motion = "auto" | "full" | "less";
/** `auto`: all of it, until the device proves too slow for that. */
export type Graphics = "auto" | "high" | "low";
/** Where the button to drive is. */
export type Hand = "left" | "right";
export interface Settings {
  format: GameMode;
  control: ControlMode;
  mode: Mode;
  /** How many walls there are. What the map looks like is `scene`. */
  map: MapStyle;
  bots: number;
  difficulty: Difficulty;
  items: boolean;
  /** Round wins needed to take the match; 0 = endless. */
  target: number;
  /** The map to look at; plays no part in the rules. */
  scene: MapId;
  /** Tank colours of the first and the second person at this device, never the same. */
  colors: readonly [string, string];
  /** Master switch, the button in the game. */
  sound: boolean;
  /** Volume: 0 = silent, 1 = low, 2 = high. */
  effects: number;
  music: number;
  vibration: boolean;
  motion: Motion;
  /** Lights and shadows are for `high` only. */
  graphics: Graphics;
  /** Rain, snow and the like, whatever the map has. */
  weather: boolean;
  /** Size of the touch buttons: 0 = small, 1 = medium, 2 = large. */
  buttons: number;
  hand: Hand;
}

export const DEFAULTS: Settings = {
  colors: [PLAYERS.p1, PLAYERS.p2],
  format: "ffa",
  control: "spin",
  mode: "solo",
  map: "mixed",
  bots: 6,
  difficulty: "normal",
  items: true,
  target: 0,
  scene: DEFAULT_MAP,
  sound: true,
  effects: 2,
  music: 1,
  vibration: true,
  motion: "auto",
  graphics: "auto",
  weather: true,
  buttons: 1,
  hand: "left",
};

type DeviceKey =
  ("effects" | "music" | "vibration" | "motion") | ("graphics" | "weather" | "buttons" | "hand");
type MatchKey = Exclude<keyof Settings, DeviceKey | "scene" | "sound" | "colors">;

const onOff: Option["choices"] = [
  [true, vi.on],
  [false, vi.off],
];

/** What a match is played with. Drives the menu and the validation of stored settings. */
export const MATCH_OPTIONS: Option<MatchKey>[] = [
  { key: "format", label: vi.settings.format, choices: Object.entries(vi.format) },
  { key: "control", label: vi.settings.control, choices: Object.entries(vi.control) },
  { key: "mode", label: vi.settings.mode, choices: Object.entries(vi.mode) },
  { key: "map", label: vi.settings.map, choices: Object.entries(vi.map) },
  {
    key: "bots",
    label: vi.settings.bots,
    choices: [0, 1, 2, 3, 4, 5, 6].map((n) => [n, String(n)]),
  },
  {
    key: "difficulty",
    label: vi.settings.difficulty,
    choices: Object.entries(vi.difficulty),
    short: true,
  },
  {
    key: "items",
    label: vi.settings.items,
    choices: onOff,
    short: true,
  },
  {
    key: "target",
    label: vi.settings.target,
    choices: [[0, vi.endless], ...[3, 5, 10].map((n): [number, string] => [n, vi.rounds(n)])],
  },
];

/** What belongs to this device; can be changed at any time, also during a match. */
export const DEVICE_OPTIONS: Option<DeviceKey>[] = [
  { key: "effects", label: vi.settings.effects, choices: levels(vi.volume) },
  { key: "music", label: vi.settings.music, choices: levels(vi.volume) },
  { key: "vibration", label: vi.settings.vibration, choices: onOff },
  { key: "motion", label: vi.settings.motion, choices: Object.entries(vi.motion) },
  { key: "graphics", label: vi.settings.graphics, choices: Object.entries(vi.graphics) },
  { key: "weather", label: vi.settings.weather, choices: onOff },
  { key: "buttons", label: vi.settings.buttons, choices: levels(vi.buttonSizes) },
  { key: "hand", label: vi.settings.hand, choices: Object.entries(vi.hand) },
];

function levels(names: readonly string[]): Option["choices"] {
  return names.map((name, level) => [level, name]);
}

/** Options that the others leave without a meaning. */
export function hiddenOptions({ format }: Settings): MatchKey[] {
  if (format === "survival") return ["mode", "map", "bots", "difficulty", "items", "target"];
  if (format === "ctf") return ["bots", "target"];
  return format === "teams" ? ["bots"] : [];
}

/** The settings in a few words, leaving out what is usual or has no meaning. */
export function describeMatch(s: Settings): string {
  const hidden = new Set(hiddenOptions(s));
  const part = (key: MatchKey, text: string, shown = true) =>
    shown && !hidden.has(key) ? [text] : [];
  return [
    ...part("control", vi.control[s.control]),
    ...part("mode", vi.mode.duo, s.mode === "duo"),
    ...part("map", vi.map[s.map]),
    ...part("bots", vi.summary.bots(s.bots)),
    ...part(
      "difficulty",
      vi.summary.difficulty(vi.difficulty[s.difficulty]),
      s.bots > 0 || hidden.has("bots"),
    ),
    ...part("items", vi.summary.noItems, !s.items),
    ...part("target", vi.summary.target(s.target), s.target > 0),
  ].join(" · ");
}

/** Options that make no difference on this device. */
export function hiddenDeviceOptions(device: { vibrates: boolean; touch: boolean }): DeviceKey[] {
  return [
    ...(device.vibrates && device.touch ? [] : (["vibration"] as const)),
    ...(device.touch ? [] : (["buttons", "hand"] as const)),
  ];
}

/**
 * The settings a match is played with: survival decides most of them, so that records compare,
 * and with flags one long round is the match.
 */
export function effective(s: Settings): Settings {
  if (s.format === "ctf") return { ...s, target: 1 };
  if (s.format !== "survival") return s;
  const { map, difficulty, items } = DEFAULTS;
  return { ...s, mode: "solo", map, difficulty, items, target: 0, bots: 0 };
}

/** The settings as the menu shows them: whatever is muted has no volume. */
export function shown(s: Settings): Settings {
  return s.sound ? s : { ...s, effects: 0, music: 0 };
}

/** Choose something in the menu. Whoever turns up a volume wants to hear it, muted or not. */
export function choose(s: Settings, key: MatchKey | DeviceKey, value: Value): Settings {
  const louder = (key === "effects" || key === "music") && value !== 0;
  // The options pair each key with values of its own type.
  return { ...s, [key]: value, sound: s.sound || louder };
}

/** Give person 0 or 1 a colour. If the other one has it, the two swap. */
export function pickColor(s: Settings, person: 0 | 1, color: string): Settings {
  const old = s.colors[person];
  const other = s.colors[person ? 0 : 1];
  const rest = other === color ? old : other;
  return { ...s, colors: person ? [rest, color] : [color, rest] };
}

function parseColors(raw: unknown): Settings["colors"] {
  const [first, second] = Array.isArray(raw) ? (raw as unknown[]) : [];
  return isTankColor(first) && isTankColor(second) && first !== second
    ? [first, second]
    : DEFAULTS.colors;
}

const STORAGE_KEY = "tank.settings.v1";

/** Keep only known keys holding allowed values; anything else falls back to the default. */
export function parseSettings(raw: string | null): Settings {
  let data: unknown;
  try {
    data = JSON.parse(raw ?? "null");
  } catch {
    data = null;
  }
  if (typeof data !== "object" || data === null) return { ...DEFAULTS };
  const source = data as Record<string, unknown>;
  const valid = [...MATCH_OPTIONS, ...DEVICE_OPTIONS]
    .filter((o) => o.choices.some(([v]) => v === source[o.key]))
    .map((o) => [o.key, source[o.key]]);
  return {
    ...DEFAULTS,
    ...(Object.fromEntries(valid) as Partial<Settings>),
    ...(typeof source.scene === "string" && isMapId(source.scene) ? { scene: source.scene } : {}),
    ...(typeof source.sound === "boolean" ? { sound: source.sound } : {}),
    colors: parseColors(source.colors),
  };
}

export function loadSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(STORAGE_KEY));
  } catch {
    return { ...DEFAULTS }; // storage blocked
  }
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // Storage full or blocked: settings simply will not persist.
  }
}

function peopleOf({ mode, colors: [first, second] }: Settings): HumanSpec[] {
  if (mode === "solo") return [{ id: "p1", name: vi.you, color: first }];
  return [
    { id: "p1", name: vi.player(1), color: first },
    { id: "p2", name: vi.player(2), color: second },
  ];
}

/** Translate menu settings into a core game config. */
export function toGameConfig(chosen: Settings): GameConfig {
  const s = effective(chosen);
  const teams = hasTeams(s.format);
  const people = peopleOf(s);
  return {
    rules: "arcade",
    mode: s.format,
    control: s.control,
    map: s.map,
    difficulty: s.difficulty,
    items: s.items,
    bots: teams ? TEAMS.length * TEAM_SIZE - people.length : s.bots,
    // Two people at one device are on the same side.
    humans: teams ? people.map((h) => ({ ...h, side: TEAMS[0] })) : people,
    ghosts: s.mode === "duo",
  };
}
