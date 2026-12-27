import type { Ctx } from "../shapes.ts";
import type { Noise } from "./noise.ts";
import type { Rgb } from "./tones.ts";

/** The part of the world on the canvas, in world units, and how many pixels a unit takes. */
export interface View {
  /** Size of the arena; its top left corner is the origin. */
  width: number;
  height: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  scale: number;
  /** Size of the canvas in pixels. */
  w: number;
  h: number;
}

/** A wall between two neighbouring corners of the grid. */
export interface Segment {
  col: number;
  row: number;
  /** Runs to the right; otherwise down. */
  flat: boolean;
  /** The corner it starts from. */
  x: number;
  y: number;
  /** Hits a brick wall still takes; `STEEL` never breaks. */
  left: number;
}

/** A point of the ground; `fine`, `broad` and `path` run from 0 to 1. */
export interface Spot {
  x: number;
  y: number;
  /** Small patches and large ones. */
  fine: number;
  broad: number;
  /** How far outside the arena; 0 inside. */
  out: number;
  /** How worn by tanks that pass through the maze. */
  path: number;
}

/** A lamp that shines on the ground and the walls of a map at night. */
export interface Light {
  x: number;
  y: number;
  r: number;
  color: string;
}

/** Something that stands around the arena. */
export interface Prop {
  x: number;
  /** Where it touches the ground: what is further down is painted later. */
  y: number;
  /** Size of the shadow; 0 for what floats or lies flat. */
  shadow: number;
  /** Half the width of the shadow, for what is wider than it is deep. */
  wide?: number;
  light?: Light;
  paint(g: Ctx): void;
}

/** A place for a prop, with two random numbers to vary it. */
export interface Place {
  x: number;
  y: number;
  out: number;
  broad: number;
  q: number;
  k: number;
}

export interface MapColors {
  ui: { panel: string; accent: string; onAccent: string };
  shade: string;
  /** What a low sun in the evening leaves of white in the shade, and the colour of its beams. */
  sky: string;
  sunbeam: string;
  water: readonly [deep: string, light: string, edge: string];
  dust: string;
  chip: string;
}

/** What the sky has in store; `time` in seconds. The same time gives the same picture. */
export interface Weather {
  /** On the ground, under the tanks. */
  ground?(g: Ctx, view: View, time: number): void;
  /** In the air, over everything but names. */
  sky(g: Ctx, view: View, time: number): void;
  /** What of it shines on the arena; `strength` from 0 to 1. */
  lights?(view: View, time: number): (Light & { strength: number })[];
}

/**
 * How a map looks. Purely a picture: every map plays the same. A new map is one more of these in
 * index.ts, with its colours in theme.ts.
 */
export interface MapArt {
  colors: MapColors;
  ground(spot: Spot, noise: Noise, view: View): Rgb;
  /** What lies on all of the ground, such as paving. */
  floor?(g: Ctx, view: View): void;
  /** A little something on the ground of the arena; `q` and `k` are random numbers. */
  detail(g: Ctx, x: number, y: number, q: number, k: number): void;
  steel(g: Ctx, wall: Segment): void;
  brick(g: Ctx, wall: Segment): void;
  /** Where walls meet or end. */
  post(g: Ctx, x: number, y: number, q: number): void;
  /** How far props keep from each other and from the arena. */
  spacing: { gap: number; near: number };
  prop(place: Place, view: View): Prop | null;
  /** The sun is down: only lamps are bright. `dark` is what is left of white without one. */
  night?: {
    dark: string;
    firefly: string;
    lamp: (x: number, y: number, q: number) => Light | null;
  };
  /** What moves on the ground, under everything else; `time` in seconds. */
  waves?(g: Ctx, view: View, time: number, noise: Noise): void;
  /** Beams of sun on the ground, and how much a blast may outshine it: little where it is white. */
  light: { beams: number; shine: number };
  weather: Weather;
  /** What drifts through the air; `time` in seconds. */
  air?(g: Ctx, view: View, time: number): void;
}
