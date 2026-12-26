import { ART, BLAST } from "../theme.ts";
import { SUN, tone } from "./maps/tones.ts";
import type { Point } from "./model.ts";
import { OUTLINE, paint, type Ctx } from "./shapes.ts";

/** Traces a shape on the ground, in the coordinates of the tank. */
export type Trace = () => void;
/** A shape with upright sides, from one height above the ground to another. */
export type Layer = readonly [shape: Trace, low: number, high: number];

const { hypot } = Math;
const SUN_LENGTH = hypot(SUN.x, SUN.y);
/** How much light a side gets that looks towards (nx, ny): from -1 to 1. */
const lightOn = (nx: number, ny: number) => -(nx * SUN.x + ny * SUN.y) / SUN_LENGTH;

/**
 * Builds a tank out of layers. The map is seen from above and a little from the front, so what is
 * higher up is painted further up on the screen, whichever way the tank looks. A flat picture is
 * built the same way, only that nothing is lifted and there are no sides.
 */
export class Stand {
  readonly solid: boolean;
  private readonly g: Ctx;
  private readonly sin: number;
  private readonly cos: number;

  constructor(g: Ctx, turn: number | undefined) {
    this.g = g;
    this.solid = turn !== undefined;
    this.sin = Math.sin(turn ?? 0);
    this.cos = Math.cos(turn ?? 0);
  }

  /** From 0 to 1: how much the tank looks away from the viewer. */
  get away(): number {
    return this.solid ? Math.max(0, -this.sin) : 0;
  }

  /** Whether something at this point of the tank is in front of its middle, for the viewer. */
  isNear(x: number, y: number): boolean {
    return this.solid && x * this.sin + y * this.cos > 0;
  }

  /** Paint `z` above the ground. */
  at(z: number, draw: () => void): void {
    this.shifted(0, -z, draw);
  }

  /** The upright sides of a layer, darker towards the ground, with a dark line around it all. */
  sides([shape, low, high]: Layer, color: string, line = 4): void {
    if (!this.solid) return;
    const { g } = this;
    for (const z of [low, high])
      this.at(z, () => {
        shape();
        paint(g, null, line);
      });
    for (let z = low; z < high; z++)
      this.at(z, () => {
        shape();
        paint(g, tone(color, -0.52 + (0.26 * (z - low)) / (high - low)));
      });
  }

  /** The top of a layer, brighter towards the sun. */
  top([shape, , high]: Layer, color: string): void {
    const { g } = this;
    this.at(high, () => {
      shape();
      paint(g, tone(color, -0.06));
      g.save();
      shape();
      g.clip();
      this.shifted(-1.4, -1.7, () => {
        shape();
        paint(g, tone(color, 0.14));
      });
      g.restore();
    });
  }

  /** Move by a step on the screen, not of the tank. */
  private shifted(dx: number, dy: number, draw: () => void): void {
    if (!this.solid) {
      draw();
      return;
    }
    const { g, sin, cos } = this;
    g.save();
    g.translate(dx * cos + dy * sin, dy * cos - dx * sin);
    draw();
    g.restore();
  }
}

/** Where shells have burnt the paint: small dark splashes. */
export function paintBurns(
  g: Ctx,
  spots: readonly (readonly [x: number, y: number, r: number])[],
): void {
  for (const [x, y, r] of spots) {
    g.beginPath();
    for (let i = 0; i < 9; i++) {
      const [a, far] = [(i / 9) * Math.PI * 2, i % 2 ? r : r * 0.6];
      g.lineTo(x + Math.cos(a) * far, y + Math.sin(a) * far);
    }
    g.closePath();
    g.globalAlpha *= 0.75;
    paint(g, BLAST.edge);
    g.globalAlpha /= 0.75;
  }
}

/* ---------- Blocks with straight edges, in the coordinates of the screen ---------- */

export const rect = (x: number, y: number, w: number, h: number): readonly Point[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

export function turned(points: readonly Point[], a: number): readonly Point[] {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return points.map(([x, y]): Point => [x * c - y * s, x * s + y * c]);
}

/** Add a shape to the current path, `dx` and `dy` away. */
export function addShape(g: Ctx, points: readonly Point[], dx: number, dy: number): void {
  points.forEach(([x, y], i) => {
    if (i) g.lineTo(x + dx, y + dy);
    else g.moveTo(x + dx, y + dy);
  });
  g.closePath();
}

/** The dark line around a block. */
export function ink(g: Ctx, points: readonly Point[], low: number, high: number): void {
  g.beginPath();
  for (const z of [low, high]) addShape(g, points, 0, -z);
  paint(g, OUTLINE, 2.6);
}

/** A block, every side of it as bright as the sun makes it. `top`: how bright its top is. */
export function block(
  g: Ctx,
  points: readonly Point[],
  [low, high]: readonly [number, number],
  color: string,
  top = 0.1,
): void {
  const sides = points.map(([x1, y1], i) => {
    const [x2, y2] = points[(i + 1) % points.length] ?? [x1, y1];
    const length = hypot(x2 - x1, y2 - y1) || 1;
    return { x1, y1, x2, y2, nx: (y2 - y1) / length, ny: (x1 - x2) / length };
  });
  g.lineWidth = 0.6;
  for (const { x1, y1, x2, y2, nx, ny } of sides) {
    if (ny <= 0.01) continue; // on the far side
    g.beginPath();
    g.moveTo(x1, y1 - low);
    g.lineTo(x2, y2 - low);
    g.lineTo(x2, y2 - high);
    g.lineTo(x1, y1 - high);
    g.closePath();
    g.fillStyle = g.strokeStyle = tone(color, -0.38 + lightOn(nx, ny) * 0.24);
    g.fill();
    g.stroke();
  }
  g.beginPath();
  addShape(g, points, 0, -high);
  paint(g, tone(color, top));
  // The edges that look at the sun catch it.
  g.strokeStyle = tone(color, 0.6);
  g.lineWidth = 1.2;
  const { globalAlpha } = g;
  for (const { x1, y1, x2, y2, nx, ny } of sides) {
    const light = lightOn(nx, ny);
    if (light < 0.25) continue;
    g.globalAlpha = globalAlpha * light * 0.9;
    g.beginPath();
    g.moveTo(x1, y1 - high);
    g.lineTo(x2, y2 - high);
    g.stroke();
  }
  g.globalAlpha = globalAlpha;
}

/* ---------- Shadow ---------- */

/** Roughly the outline of every model: hull and tracks, turret, gun; with their heights. */
const SHADOW: readonly (readonly [points: readonly Point[], height: number])[] = [
  [rect(-17, -15.5, 33, 31), 5.5],
  [rect(-13, -9, 25, 18), 9],
  [rect(-8, -8, 16, 16), 13.5],
  [rect(8, -3, 14, 6), 6],
];
const SHADOW_STEPS = 10;

/** What a solid tank at the origin, seen at angle `turn`, throws on the ground. */
export function paintShadow(g: Ctx, turn: number, color: string): void {
  g.beginPath();
  for (const [points, height] of SHADOW) {
    const seen = turned(points, turn);
    for (let i = 0; i <= SHADOW_STEPS; i++) {
      const far = (height * i) / SHADOW_STEPS;
      addShape(g, seen, far * SUN.x, far * SUN.y);
    }
  }
  paint(g, color);
}

/** The shield: a glass dome over the tank. */
export function paintDome(g: Ctx, r: number, color: string): void {
  const glass = g.createRadialGradient(-r * 0.27, -r * 0.33, r * 0.13, 0, 0, r);
  ART.dome.forEach((stop, i) => {
    glass.addColorStop([0, 0.7, 1][i] ?? 1, stop);
  });
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  paint(g, null, 5, ART.white);
  paint(g, glass, 2.6, color);
  g.lineCap = "round";
  g.beginPath();
  g.arc(0, 0, r - 6, 3.5, 4.2);
  paint(g, null, 4, ART.white);
}
