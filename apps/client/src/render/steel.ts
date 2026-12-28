import { ART } from "../theme.ts";
import { trimFor } from "./color.ts";
import { tone } from "./maps/tones.ts";
import {
  isEmblem,
  paintEmblem,
  paintPattern,
  plate,
  trace,
  TREAD_GAP,
  type Painter,
  type Point,
  type TankPose,
} from "./model.ts";
import { box, dot, lines, OUTLINE, paint, shade, tint, type Ctx } from "./shapes.ts";
import { addShape, block, ink, paintBurns, rect, turned } from "./solid.ts";

const HULL: readonly Point[] = [
  [-15, -10],
  [9, -10],
  [16, -5.5],
  [16, 5.5],
  [9, 10],
  [-15, 10],
];
const TURRET: readonly Point[] = [
  [-9, -5],
  [-5.8, -8.3],
  [3.4, -8.3],
  [9.6, -3.7],
  [9.6, 3.7],
  [3.4, 8.3],
  [-5.8, 8.3],
  [-9, 5],
];
const TURRET_TOP = TURRET.map(([x, y]): Point => [x * 0.85, y * 0.85]);
/** The sloping plate at the front, and the gilded edge of it. */
const GLACIS: readonly Point[] = [
  [9.4, -8.4],
  [14.8, -4.9],
  [14.8, 4.9],
  [9.4, 8.4],
];
const NOSE: readonly Point[] = [
  [12.6, -6.3],
  [14.8, -4.9],
  [14.8, 4.9],
  [12.6, 6.3],
];
/** The lit side of the turret top. */
const TURRET_LIGHT: readonly Point[] = [
  [-12, -12],
  [14, -12],
  [14, -2.6],
  [4, -5.3],
  [-12, -5.3],
];
const HATCH_X = -1.6;

/** Seen straight from above, for the pictures around the game. */
const flatSteel: Painter = (g, color, pose) => {
  const recoil = 3.5 * (pose.kick ?? 0);
  const offset = (pose.tread ?? 0) % TREAD_GAP;
  const pattern = pose.look?.pattern ?? "plain";
  const emblem = isEmblem(pattern);
  const trim = trimFor(color);
  const dark = shade(color, 0.72);
  const light = tint(color, 0.38);
  // The white rim that lifts the tank off the grass.
  box(g, [-16.5, -15.5, 32, 31, 4], ART.white, 5.5, ART.white);
  trace(g, HULL);
  paint(g, ART.white, 5.5, ART.white);
  box(g, [8 - recoil, -3.4, 18, 6.8, 2], ART.white, 5.5, ART.white);
  box(g, [-18.6, -6.6, 5, 13.2, 2], ART.white, 5, ART.white);

  // Exhausts and tracks.
  for (const y of [-6.4, 2.6]) {
    box(g, [-18.8, y, 6, 3.8, 1.4], ART.exhaust, 1.7);
    lines(g, [[-17.2, y + 1.2, -17.2, y + 2.6]], OUTLINE, 1.3);
  }
  for (const y of [-15.5, 7.5]) {
    box(g, [-16.5, y, 32, 8, 3.4], ART.tread, 2);
    for (let x = -14.6 + offset; x < 14.4; x += TREAD_GAP)
      lines(g, [[x, y + 1.8, x, y + 6.2]], ART.treadLine, 1.6);
  }

  // Hull.
  plate(g, HULL, dark, 2);
  box(g, [-13.8, -8.8, 22.4, 17.6, 0], color);
  paintPattern(g, pattern, color, () => {
    g.beginPath();
    g.rect(-13.8, -8.8, 22.4, 17.6);
  });
  plate(g, GLACIS, light);
  plate(g, NOSE, trim);
  for (const y of [-12.8, 9.2]) {
    box(g, [-13.4, y, 24.4, 3.6, 1.6], ART.armour, 1.6);
    lines(g, [[-8.6, y + 1.4, 5.4, y + 1.4]], ART.white, 1.1);
    for (const x of [-11.4, 8.8]) dot(g, x, y + 1.8, 0.8, OUTLINE);
  }
  for (const side of [-1, 1]) {
    box(g, [-14.6, side * 6.9 - 1.4, 2.4, 2.8, 0.8], ART.tailLight, 1);
    dot(g, 11.8, side * 5.7, 1.9, ART.headLight, 1.2);
  }
  box(g, [-11.6, -4.6, 4.6, 9.2, 1.2], ART.tread, 1.6);
  for (const y of [-2.4, 0, 2.4]) lines(g, [[-10.6, y, -9, y]], ART.treadLine, 1);

  // Gun.
  box(g, [8 - recoil, -2.9, 14, 5.8, 1.2], color, 1.9);
  lines(g, [[14 - recoil, -1, 18 - recoil, -1]], tint(color, 0.62), 1.5);
  box(g, [9.6 - recoil, -3.7, 3.4, 7.4, 1.2], trim, 1.6);
  box(g, [19.6 - recoil, -4.4, 6.2, 8.8, 2], ART.armour, 1.9);
  lines(g, [[22.7 - recoil, -2.1, 22.7 - recoil, 2.1]], OUTLINE, 1.5);

  // Turret.
  plate(g, TURRET, dark, 2);
  plate(g, TURRET_TOP, color);
  g.save();
  trace(g, TURRET_TOP);
  g.clip();
  plate(g, TURRET_LIGHT, light);
  g.restore();
  paintPattern(g, pattern, color, () => {
    trace(g, TURRET_TOP);
  });
  for (const y of [-5.6, 5.6]) dot(g, -4.6, y, 0.75, shade(color, 0.5));
  if (emblem) paintEmblem(g, pattern, trim, HATCH_X);
  else if (!pose.dead) {
    dot(g, HATCH_X, 0, 4.3, trim, 1.7);
    dot(g, HATCH_X, 0, 2.7, tint(trim, 0.45));
    lines(g, [[-2.8, -0.9, -1.9, -1.6]], ART.white, 1.1);
  }
  box(g, [4.7, -2.1, 2.4, 4.2, 0.9], OUTLINE);

  if (pose.dead)
    lines(
      g,
      [
        [-6, -5, 4, 5],
        [4, -5, -6, 5],
      ],
      OUTLINE,
      2.8,
    );
};

/* ---------- The same tank as a solid thing ---------- */

const TRACKS = [rect(-17, -15.5, 33, 8), rect(-17, 7.5, 33, 8)] as const;
/** From where to where each part reaches above the ground. */
const HEIGHT = {
  track: [0, 5.5],
  pack: [2, 7],
  hull: [3, 8],
  turret: [8, 13.5],
  gun: [9, 12.6],
  muzzle: [8.4, 13.2],
} as const;
const BURNS = {
  hull: [
    [-12, 5, 3.6],
    [11, -4, 3],
    [-12, -6, 3],
  ],
  turret: [
    [-6, 4.4, 2.8],
    [5, -3.6, 2.8],
  ],
} as const;

/** What stands on the hull, seen at angle `a`. */
const upperParts = (a: number, recoil: number) => ({
  turret: turned(TURRET, a),
  gun: turned(rect(7 - recoil, -2.7, 15, 5.4), a),
  muzzle: turned(rect(19.5 - recoil, -4, 6.4, 8), a),
});

/** Paint on a level `z` above the ground, in the coordinates of a tank at angle `a`. */
function paintOn(g: Ctx, a: number, z: number, draw: () => void): void {
  g.save();
  g.translate(0, -z);
  g.rotate(a);
  draw();
  g.restore();
}

/**
 * Only the marks of lost lives, as they show on a tank seen at angle `a`: painted over a whole one,
 * it looks like one that is `hurt`, whatever its colour.
 */
export function paintSteelBurns(g: Ctx, a: number, hurt: number): void {
  g.lineJoin = g.lineCap = "round";
  paintOn(g, a, HEIGHT.hull[1], () => {
    paintBurns(g, BURNS.hull.slice(0, hurt + 1));
  });
  // Whatever is above the hull hides some of it.
  const { turret, gun, muzzle } = upperParts(a, 0);
  g.globalCompositeOperation = "destination-out";
  ink(g, gun, ...HEIGHT.gun);
  ink(g, muzzle, ...HEIGHT.muzzle);
  ink(g, turret, ...HEIGHT.turret);
  g.globalCompositeOperation = "source-over";
  paintOn(g, a, HEIGHT.turret[1], () => {
    paintBurns(g, BURNS.turret.slice(0, hurt));
  });
}

/** In the coordinates of the screen: only what is flat on top of a block is turned with the tank. */
function solidSteel(g: Ctx, color: string, a: number, pose: TankPose): void {
  const recoil = 5 * (pose.kick ?? 0);
  const pattern = pose.look?.pattern ?? "plain";
  const hurt = pose.hurt ?? 0;
  const trim = trimFor(color);
  const tracks = TRACKS.map((track, i) => ({ track: turned(track, a), i }));
  const hull = turned(HULL, a);
  const { turret, gun, muzzle } = upperParts(a, recoil);
  const pack = turned(rect(-19, -6, 5, 12), a);
  const on = (z: number, draw: () => void) => {
    paintOn(g, a, z, draw);
  };

  // The white rim that lifts the tank off the ground, and the dark line within.
  g.beginPath();
  for (const [part, levels] of [
    ...tracks.map(({ track }) => [track, HEIGHT.track] as const),
    ...([[hull, HEIGHT.hull] as const, [turret, HEIGHT.turret] as const] as const),
    ...([[gun, HEIGHT.gun] as const, [muzzle, HEIGHT.muzzle] as const] as const),
    [pack, HEIGHT.pack] as const,
  ])
    for (const z of levels) addShape(g, part, 0, -z);
  paint(g, null, 6.4, ART.white);
  paint(g, OUTLINE, 3.4);

  // The far one first.
  const middle = (points: readonly Point[]) => points.reduce((sum, [, y]) => sum + y, 0);
  for (const { track, i } of tracks.sort((p, q) => middle(p.track) - middle(q.track))) {
    block(g, track, HEIGHT.track, ART.tread, 0);
    on(HEIGHT.track[1], () => {
      const y = i ? 7.5 : -15.5;
      for (let x = -15.6 + ((pose.tread ?? 0) % TREAD_GAP); x < 15.4; x += TREAD_GAP)
        lines(g, [[x, y + 1.4, x, y + 6.6]], ART.treadLine, 1.6);
      const skirt = i ? y + 3.6 : y + 0.8;
      box(g, [-13, skirt, 24, 3.6, 1.2], ART.armour, 1.8);
      lines(g, [[-8.6, skirt + 1.3, 5.4, skirt + 1.3]], ART.white, 1.1);
    });
  }
  block(g, pack, HEIGHT.pack, ART.exhaust, 0.2);
  ink(g, hull, ...HEIGHT.hull);
  block(g, hull, HEIGHT.hull, color, 0.04);
  on(HEIGHT.hull[1], () => {
    paintPattern(g, pattern, color, () => {
      trace(g, HULL);
    });
    plate(g, GLACIS, tone(color, 0.36));
    plate(g, NOSE, trim);
    for (const side of [-1, 1]) {
      dot(g, 11.4, side * 5.9, 1.7, ART.headLight);
      box(g, [-14.4, side * 7 - 1.3, 2, 2.6, 0.6], ART.tailLight);
    }
    if (hurt) paintBurns(g, BURNS.hull.slice(0, hurt + 1));
  });

  const barrel = () => {
    ink(g, gun, ...HEIGHT.gun);
    block(g, gun, HEIGHT.gun, color, 0.24);
    on(HEIGHT.gun[1], () => {
      box(g, [9.6 - recoil, -2.7, 3, 5.4, 0], trim);
      lines(g, [[14 - recoil, -1, 17.6 - recoil, -1]], tint(color, 0.7), 1.3);
    });
    ink(g, muzzle, ...HEIGHT.muzzle);
    block(g, muzzle, HEIGHT.muzzle, ART.armour, 0.3);
    on(HEIGHT.muzzle[1], () => {
      lines(g, [[22.8 - recoil, -2, 22.8 - recoil, 2]], OUTLINE, 1.4);
    });
  };
  const behind = Math.sin(a) < 0;
  if (behind) barrel();
  ink(g, turret, ...HEIGHT.turret);
  block(g, turret, HEIGHT.turret, color, 0.24);
  if (!behind) barrel();
  on(HEIGHT.turret[1], () => {
    paintPattern(g, pattern, color, () => {
      trace(g, TURRET_TOP);
    });
    if (isEmblem(pattern)) paintEmblem(g, pattern, trim, HATCH_X);
    else {
      dot(g, HATCH_X, 0, 3.8, trim, 1.7);
      g.rotate(-a); // the light on it stays where the sun is
      dot(g, HATCH_X * Math.cos(a) - 1, HATCH_X * Math.sin(a) - 1, 1.3, ART.white);
      g.rotate(a);
    }
    if (hurt) paintBurns(g, BURNS.turret.slice(0, hurt));
  });
}

export const steel: Painter = (g, color, pose) => {
  if (pose.turn === undefined) {
    flatSteel(g, color, pose);
    return;
  }
  g.save();
  g.rotate(-pose.turn);
  solidSteel(g, color, pose.turn, pose);
  g.restore();
};
