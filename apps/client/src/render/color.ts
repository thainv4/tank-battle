import { ART, UI } from "../theme.ts";

/**
 * Relative luminance above which a colour takes dark text. It sits above WCAG's
 * contrast crossover (about 0.18) on purpose: white text keeps saturated mid-tones such
 * as blue and red looking bright, and those still clear 3:1 for the bold name tags.
 */
const LIGHT_LUMINANCE = 0.33;
/** RGB distance under which the antenna would blend into the tank body. */
const ANTENNA_MIN_DISTANCE = 48;

/** Channels 0–255 of a `#rgb` or `#rrggbb` colour. */
export function rgb(hex: string): [number, number, number] {
  const long = /^#[0-9a-f]{6}$/i.test(hex);
  if (!long && !/^#[0-9a-f]{3}$/i.test(hex)) throw new Error(`Not a hex colour: ${hex}`);
  const channel = (i: number) =>
    long ? parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) : parseInt(hex.charAt(1 + i), 16) * 17;
  return [channel(0), channel(1), channel(2)];
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Euclidean distance between two colours in RGB space (0 to about 441). */
export function colorDistance(a: string, b: string): number {
  const p = rgb(a);
  const q = rgb(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** Text colour that stays legible on a background of colour `bg`. */
export const readableOn = (bg: string): string =>
  luminance(bg) > LIGHT_LUMINANCE ? UI.ink : UI.white;

/** Antenna colour that stands out from a tank body of colour `body`. */
export const antennaFor = (body: string): string =>
  colorDistance(body, ART.antenna) < ANTENNA_MIN_DISTANCE ? ART.antennaAlt : ART.antenna;
