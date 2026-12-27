export type Rgb = readonly [r: number, g: number, b: number];

/** The way a shadow falls, per unit of height. */
export const SUN = { x: 0.93, y: 0.6 } as const;

const LIGHT: Rgb = [255, 250, 225];
const DARK: Rgb = [20, 18, 50];

/** The parts of a #rrggbb colour. */
export function rgb(color: string): Rgb {
  const part = (i: number) => parseInt(color.slice(i, i + 2), 16);
  return [part(1), part(3), part(5)];
}

export function mix(a: Rgb, b: Rgb, share: number): Rgb {
  const part = (i: 0 | 1 | 2) => a[i] + (b[i] - a[i]) * share;
  return [part(0), part(1), part(2)];
}

const css = (color: Rgb) =>
  `#${color.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;

/** A colour in sunlight (`by` above 0) or in shade (below 0). */
export function tone(color: string, by: number): string {
  return css(mix(rgb(color), by > 0 ? LIGHT : DARK, Math.abs(by)));
}

/** One of many stones of the same kind: `q` from 0 to 1 makes it a little darker or lighter. */
export function vary(color: string, q: number): string {
  return tone(color, (q - 0.5) * 0.36);
}

/** A colour for every number from 0 to 1, passing through all the given ones. */
export function ramp(colors: readonly string[]): (t: number) => Rgb {
  const stops = colors.map(rgb);
  const last = stops.length - 1;
  return (t) => {
    const at = Math.max(0, Math.min(0.9999, t)) * last;
    const i = Math.floor(at);
    const from = stops[i] ?? DARK;
    return mix(from, stops[i + 1] ?? from, at - i);
  };
}
