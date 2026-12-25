import { ART } from "../theme.ts";

export type Ctx = CanvasRenderingContext2D;
export type Fill = string | CanvasGradient;

export const OUTLINE: string = ART.outline;
const FULL = Math.PI * 2;

/** Darken a #rrggbb colour by factor `k`. */
export function shade(color: string, k: number): string {
  const channel = (i: number) =>
    Math.round(parseInt(color.slice(i, i + 2), 16) * k)
      .toString(16)
      .padStart(2, "0");
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

/** Mix a #rrggbb colour with white; `k` is the share of white. */
export function tint(color: string, k: number): string {
  const channel = (i: number) => {
    const v = parseInt(color.slice(i, i + 2), 16);
    return Math.round(v + (255 - v) * k)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

/** Fill and/or outline the current path. */
export function paint(g: Ctx, fill: Fill | null, lineWidth = 0, stroke = OUTLINE): void {
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (lineWidth) {
    g.lineWidth = lineWidth;
    g.strokeStyle = stroke;
    g.stroke();
  }
}

export function box(
  g: Ctx,
  [x, y, w, h, r]: readonly [number, number, number, number, number],
  fill: Fill | null,
  lineWidth = 0,
  stroke = OUTLINE,
): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  paint(g, fill, lineWidth, stroke);
}

export function dot(
  g: Ctx,
  x: number,
  y: number,
  r: number,
  fill: string | null,
  lineWidth = 0,
  stroke = OUTLINE,
): void {
  g.beginPath();
  g.arc(x, y, r, 0, FULL);
  paint(g, fill, lineWidth, stroke);
}

export function ellipse(g: Ctx, x: number, y: number, rx: number, ry: number, fill: string): void {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, FULL);
  paint(g, fill);
}

export type Segment = readonly [x1: number, y1: number, x2: number, y2: number];

export function lines(
  g: Ctx,
  segments: readonly Segment[],
  color: string,
  width: number,
  dx = 0,
  dy = 0,
): void {
  g.beginPath();
  for (const [x1, y1, x2, y2] of segments) {
    g.moveTo(x1 + dx, y1 + dy);
    g.lineTo(x2 + dx, y2 + dy);
  }
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
}

/** One line through all points, given as x1, y1, x2, y2, … */
export function polyline(g: Ctx, points: readonly number[], color: string, width: number): void {
  g.beginPath();
  for (let i = 0; i + 1 < points.length; i += 2) g.lineTo(points[i] ?? 0, points[i + 1] ?? 0);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
}

/** Trace an `n`-pointed star; call `paint` afterwards. */
export function spikes(
  g: Ctx,
  x: number,
  y: number,
  n: number,
  outer: number,
  inner: number,
  rotation: number,
): void {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = rotation + (i * Math.PI) / n;
    const r = i % 2 ? inner : outer;
    g.lineTo(x + Math.sin(a) * r, y - Math.cos(a) * r);
  }
  g.closePath();
}
