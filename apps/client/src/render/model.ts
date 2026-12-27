import type { Look } from "@tank/protocol";
import { readableOn } from "./color.ts";
import { dot, lines, paint, spikes, type Ctx } from "./shapes.ts";

/** What all models of tanks have in common. */
export interface TankPose {
  dead?: boolean;
  /**
   * The angle at which it is seen. With it, the tank stands on the ground as a solid thing, lit by
   * the sun of the map; without, it is a flat picture that may be turned at will.
   */
  turn?: number;
  /** Lives lost so far, which leave their marks on a solid tank. */
  hurt?: number;
  /** Recoil: 1 when the gun has just fired, 0 when it is back in place. */
  kick?: number;
  look?: Look;
  /** Distance driven, animates the tracks. */
  tread?: number;
}

export type Painter = (g: Ctx, color: string, pose: TankPose) => void;

/** From one link of a track to the next. */
export const TREAD_GAP = 4.6;

export type Point = readonly [x: number, y: number];

export function trace(g: Ctx, points: readonly Point[]): void {
  g.beginPath();
  for (const [x, y] of points) g.lineTo(x, y);
  g.closePath();
}

export function plate(g: Ctx, points: readonly Point[], fill: string, lineWidth = 0): void {
  trace(g, points);
  paint(g, fill, lineWidth);
}

const CROWN: readonly Point[] = [
  [3.8, -5],
  [-3.4, -5.8],
  [-0.4, -2.5],
  [-4.6, 0],
  [-0.4, 2.5],
  [-3.4, 5.8],
  [3.8, 5],
];

export type Pattern = Look["pattern"];
type Emblem = Extract<Pattern, "star" | "crown">;
export const isEmblem = (pattern: Pattern): pattern is Emblem =>
  pattern === "star" || pattern === "crown";

/** A star or a crown on the back of the tank, around `x`. */
export function paintEmblem(g: Ctx, pattern: Emblem, color: string, x: number): void {
  if (pattern === "star") spikes(g, x, 0, 5, 6, 2.8, Math.PI / 2);
  else
    trace(
      g,
      CROWN.map(([dx, y]): Point => [x + dx, y]),
    );
  paint(g, color, 1.5);
}

/** Within `area` only, and nothing for emblems; thin enough to leave the colour of the tank in charge. */
export function paintPattern(
  g: Ctx,
  pattern: Pattern,
  color: string,
  area: () => void,
  spots = SPOTS,
): void {
  if (pattern === "plain" || isEmblem(pattern)) return;
  const ink = readableOn(color);
  g.save();
  area();
  g.clip();
  g.globalAlpha *= 0.65;
  if (pattern === "stripes")
    for (let x = -17; x < 12; x += 5.5) lines(g, [[x, 9, x + 6, -9]], ink, 2);
  else if (pattern === "zigzag")
    for (const x of [-10.5, -5, 4, 8.5])
      lines(
        g,
        [
          [x, -9, x - 2.5, -4.5],
          [x - 2.5, -4.5, x, 0],
          [x, 0, x - 2.5, 4.5],
          [x - 2.5, 4.5, x, 9],
        ],
        ink,
        1.7,
      );
  else for (const [x, y, r] of spots[pattern]) dot(g, x, y, r, ink);
  g.restore();
}

export const SPOTS: Record<
  "dots" | "camo",
  readonly (readonly [x: number, y: number, r: number])[]
> = {
  dots: [-1, 1].flatMap((side) => [
    [-11.5, side * 6.6, 1.9] as const,
    [-6.6, side * 2.6, 1.6] as const,
    [-1.6, side * 6, 1.6] as const,
    [3.3, side * 4.4, 1.7] as const,
    [7, side * 7.4, 1.7] as const,
  ]),
  camo: [
    [-11, -7, 3.4],
    [-12, 6, 2.8],
    [-7, 3, 2.4],
    [-3, -6.2, 2.8],
    [2, 6, 2.8],
    [4.6, -4, 2.2],
    [7.6, 7.6, 2.4],
  ],
};
