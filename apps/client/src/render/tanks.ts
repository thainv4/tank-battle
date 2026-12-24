import type { Look } from "@tank/protocol";
import { ART } from "../theme.ts";
import { colorDistance, readableOn, trimFor } from "./color.ts";
import { box, dot, lines, OUTLINE, paint, shade, spikes, tint, type Ctx } from "./shapes.ts";

export interface TankPose {
  dead?: boolean;
  /** Muzzle flash with recoil. */
  flash?: boolean;
  look?: Look;
  /** Distance driven, animates the tracks. */
  tread?: number;
}

type Painter = (g: Ctx, color: string, pose: TankPose) => void;

const TREAD_GAP = 4.6;

type Point = readonly [x: number, y: number];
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

function trace(g: Ctx, points: readonly Point[]): void {
  g.beginPath();
  for (const [x, y] of points) g.lineTo(x, y);
  g.closePath();
}

function plate(g: Ctx, points: readonly Point[], fill: string, lineWidth = 0): void {
  trace(g, points);
  paint(g, fill, lineWidth);
}

const steel: Painter = (g, color, pose) => {
  const recoil = pose.flash ? 3.5 : 0;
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

const CROWN: readonly Point[] = [
  [3.8, -5],
  [-3.4, -5.8],
  [-0.4, -2.5],
  [-4.6, 0],
  [-0.4, 2.5],
  [-3.4, 5.8],
  [3.8, 5],
];

type Pattern = Look["pattern"];
type Emblem = Extract<Pattern, "star" | "crown">;
const isEmblem = (pattern: Pattern): pattern is Emblem => pattern === "star" || pattern === "crown";

/** A star or a crown on the back of the tank, around `x`. */
function paintEmblem(g: Ctx, pattern: Emblem, color: string, x: number): void {
  if (pattern === "star") spikes(g, x, 0, 5, 6, 2.8, Math.PI / 2);
  else
    trace(
      g,
      CROWN.map(([dx, y]): Point => [x + dx, y]),
    );
  paint(g, color, 1.5);
}

/** Within `area` only, and nothing for emblems; thin enough to leave the colour of the tank in charge. */
function paintPattern(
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

const SPOTS: Record<"dots" | "camo", readonly (readonly [x: number, y: number, r: number])[]> = {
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

/* ---------- Animals ---------- */

type Trace = () => void;
/** Dots all over, as every animal hides another part of its back. */
const ANIMAL_SPOTS: typeof SPOTS = {
  camo: SPOTS.camo,
  dots: [-13, -9, -5, -1, 3, 7, 11].flatMap((x, i) =>
    (i % 2 ? [-9.6, -4.8, 0, 4.8, 9.6] : [-7.2, -2.4, 2.4, 7.2]).map((y) => [x, y, 1.35] as const),
  ),
};
const SIDES = [-1, 1] as const;
const RIM = 6.5;

function oval(g: Ctx, x: number, y: number, rx: number, ry: number, rotation = 0): void {
  g.beginPath();
  g.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
}

/** The white rim that lifts the animal off the grass, around every part of it. */
function rim(g: Ctx, parts: readonly Trace[]): void {
  for (const part of parts) {
    part();
    paint(g, ART.white, RIM, ART.white);
  }
}

/** Fill a shape, darker along its lower edge, with the pattern of the tank on it. */
function body(g: Ctx, part: Trace, color: string, pattern: Pattern): void {
  part();
  paint(g, shade(color, 0.78));
  g.save();
  part();
  g.clip();
  g.translate(-0.5, -1.6);
  part();
  paint(g, color);
  g.restore();
  paintPattern(g, pattern, color, part, ANIMAL_SPOTS);
  part();
  paint(g, null, 2);
}

function cross(g: Ctx, x: number, r: number, color: string): void {
  lines(
    g,
    [
      [x - r, -r, x + r, r],
      [x + r, -r, x - r, r],
    ],
    color,
    2.8,
  );
}

/** Two tracks, `x` to `x + w`, with their outer edges at `outer`. */
function tracks(
  g: Ctx,
  [x, w, h, r, outer]: readonly [number, number, number, number, number],
  [fill, line]: readonly [string, string],
  driven: number,
): void {
  for (const y of [-outer, outer - h]) {
    box(g, [x, y, w, h, r], fill, 2);
    g.save();
    g.beginPath();
    g.roundRect(x + 1, y + 1, w - 2, h - 2, r);
    g.clip();
    for (let i = x + (driven % TREAD_GAP); i < x + w; i += TREAD_GAP)
      lines(g, [[i, y + 2, i, y + h - 2]], line, 1.7);
    g.restore();
  }
}

/** A short round gun that starts at `x`. */
function softGun(g: Ctx, x: number, length: number, color: string): void {
  box(g, [x, -3, length, 6, 2.6], color, 1.9);
  lines(g, [[x + 3, -1, x + length - 4, -1]], tint(color, 0.6), 1.4);
  box(g, [x + length - 3, -4.2, 5.4, 8.4, 2.7], trimFor(color), 1.9);
}

const softGunRim = (g: Ctx, x: number) => () => {
  g.beginPath();
  g.roundRect(x, -4.2, 15.6, 8.4, 3);
};

const crab: Painter = (g, color, pose) => {
  const pattern = pose.look?.pattern ?? "plain";
  const recoil = pose.flash ? 2.5 : 0;
  // The claws snap shut with every shot.
  const gap = pose.flash ? 0.1 : 0.42;
  const light = tint(color, 0.38);
  const trim = trimFor(color);
  const shell = () => {
    g.beginPath();
    g.moveTo(8.6, 0);
    g.bezierCurveTo(8.6, -9, 4, -13, -3, -12.6);
    g.bezierCurveTo(-11, -12, -14, -6, -14, 0);
    g.bezierCurveTo(-14, 6, -11, 12, -3, 12.6);
    g.bezierCurveTo(4, 13, 8.6, 9, 8.6, 0);
    g.closePath();
  };
  rim(g, [
    () => {
      g.beginPath();
      g.roundRect(-14, -15.4, 22, 30.8, 6);
    },
    softGunRim(g, 7 - recoil),
    shell,
    ...SIDES.map((side) => () => {
      oval(g, 12.6, side * 10.6, 4.9, 4.9);
    }),
  ]);
  tracks(g, [-14, 22, 7.6, 3.8, 15.2], [ART.belt, ART.beltLine], pose.tread ?? 0);
  for (const side of SIDES) {
    const y = side * 10.6;
    lines(g, [[4, side * 9, 9.6, y]], OUTLINE, 5);
    lines(g, [[4, side * 9, 9.6, y]], color, 1.8);
    g.beginPath();
    g.arc(12.6, y, 4.9, gap, Math.PI * 2 - gap);
    g.lineTo(12, y);
    g.closePath();
    paint(g, color, 2);
    dot(g, 11.2, y - 1.9, 1, light);
  }
  softGun(g, 7 - recoil, 13, color);
  body(g, shell, color, pattern);
  g.beginPath();
  g.ellipse(-2.6, 0, 8.6, 9.4, 0, 3.6, 4.35);
  paint(g, null, 1.9, "rgba(255,255,255,.85)");
  for (const side of SIDES) {
    dot(g, 6.6, side * 4.4, 2.9, ART.white, 1.5);
    dot(g, 7.4, side * 4.4, 1.3, OUTLINE);
  }
  if (pose.dead) cross(g, -3, 4.2, inkOn(color));
  else if (isEmblem(pattern)) paintEmblem(g, pattern, trim, -3.6);
  else {
    dot(g, -3.4, 0, 3.4, trim, 1.6);
    dot(g, -3.4, 0, 2.1, tint(trim, 0.45));
    for (const side of SIDES) dot(g, -8.6, side * 4.4, 1.2, light);
  }
};

/** Outline colour, or a light one where that would drown. */
const inkOn = (color: string): string =>
  colorDistance(color, OUTLINE) < INK_MIN_DISTANCE ? ART.beltLine : OUTLINE;
const INK_MIN_DISTANCE = 80;

const cat: Painter = (g, color, pose) => {
  const pattern = pose.look?.pattern ?? "plain";
  const recoil = pose.flash ? 2.5 : 0;
  const driven = pose.tread ?? 0;
  const wag = Math.sin(driven * 0.2) * 2.4;
  const step = Math.sin(driven * 0.25) * 1.4;
  const head = () => {
    oval(g, 1.6, 0, 10.6, 12.4);
  };
  const back = () => {
    oval(g, -8.4, 0, 7.6, 7.8);
  };
  const paws = SIDES.flatMap((side) => [
    () => {
      oval(g, -11 - side * step, side * 9, 4.4, 3.9);
    },
    () => {
      oval(g, 9 + side * step, side * 11.4, 4.4, 3.9);
    },
  ]);
  const ear = (side: number, inset: number) => () => {
    g.beginPath();
    g.moveTo(3.4 - inset, side * (9.4 + inset * 0.3));
    g.quadraticCurveTo(1.4 - inset * 0.5, side * (16.6 - inset), -3.2, side * (16.8 - inset * 1.3));
    g.quadraticCurveTo(
      ...([-7 + inset * 0.8, side * (14.4 - inset * 0.6)] as const),
      ...([-6.4 + inset, side * (8.4 + inset * 0.3)] as const),
    );
    g.closePath();
  };
  const tail = (color: string, width: number) => {
    g.beginPath();
    g.moveTo(-14, 0);
    g.bezierCurveTo(-19.6, wag * 0.4, -20.4, wag - 6, -16.4, wag - 8.6);
    paint(g, null, width, color);
  };

  tail(ART.white, 10.8);
  rim(g, [softGunRim(g, 8 - recoil), back, head, ...paws, ear(-1, 0), ear(1, 0)]);
  tail(OUTLINE, 6.4);
  tail(color, 3);
  dot(g, -16.4, wag - 8.6, 1.6, ART.white);
  for (const paw of paws) {
    paw();
    paint(g, ART.white, 2);
  }
  softGun(g, 9 - recoil, 11, color);
  body(g, back, color, pattern);
  for (const side of SIDES) {
    ear(side, 0)();
    paint(g, color, 2);
    ear(side, 2.3)();
    paint(g, ART.blush);
  }
  body(g, head, color, pattern);
  // Muzzle.
  g.save();
  head();
  g.clip();
  oval(g, 10.4, 0, 4.6, 5.4);
  paint(g, ART.white);
  g.restore();
  head();
  paint(g, null, 2);
  if (pose.dead) cross(g, -3.8, 3.4, inkOn(color));
  else if (isEmblem(pattern)) paintEmblem(g, pattern, trimFor(color), -4.4);
  else
    lines(
      g,
      [
        [-7.4, -3, -5.4, -3],
        [-7.4, 0, -4, 0],
        [-7.4, 3, -5.4, 3],
      ],
      inkOn(color),
      2,
    );
  for (const side of SIDES) {
    const y = side * 5.7;
    dot(g, 3.6, y, 3.9, OUTLINE);
    dot(g, 2.3, y - 1.2, 1.5, ART.white);
    dot(g, 5.2, y + 1.2, 0.8, ART.white);
    oval(g, 8, side * 8.4, 1.5, 1.9);
    paint(g, ART.blush);
  }
  plate(
    g,
    [
      [7.4, -1.5],
      [9.3, 0],
      [7.4, 1.5],
    ],
    ART.nose,
    1,
  );
};

/** Trace a round eye with a piece cut off at angle `cut`, which is what makes it angry. */
function slantedEye(g: Ctx, x: number, y: number, r: number, cut: number, half: number): void {
  g.beginPath();
  g.arc(x, y, r, cut + half, cut - half + Math.PI * 2);
  g.closePath();
}

const dino: Painter = (g, color, pose) => {
  const pattern = pose.look?.pattern ?? "plain";
  const recoil = pose.flash ? 3.5 : 0;
  const driven = pose.tread ?? 0;
  const wag = Math.sin(driven * 0.2) * 2.4;
  const trim = trimFor(color);
  const back = () => {
    g.beginPath();
    g.moveTo(-1, -9);
    g.bezierCurveTo(-6, -10.4, -9.6, -7, -12, -3.6);
    g.quadraticCurveTo(-15, -2, -20, wag);
    g.quadraticCurveTo(-15, 2, -12, 3.6);
    g.bezierCurveTo(-9.6, 7, -6, 10.4, -1, 9);
    g.closePath();
  };
  const head = () => {
    g.beginPath();
    g.moveTo(-2, -7);
    g.quadraticCurveTo(0, -11, 4, -10.6);
    g.quadraticCurveTo(9, -10, 14, -6.4);
    g.lineTo(14, 6.4);
    g.quadraticCurveTo(9, 10, 4, 10.6);
    g.quadraticCurveTo(0, 11, -2, 7);
    g.closePath();
  };
  rim(g, [
    () => {
      g.beginPath();
      g.roundRect(-14, -15.2, 27, 30.4, 5);
    },
    () => {
      g.beginPath();
      g.roundRect(8 - recoil, -4.4, 17, 8.8, 3);
    },
    back,
    head,
  ]);
  tracks(g, [-14, 27, 7.4, 3.6, 15.2], [ART.tread, ART.treadLine], driven);
  body(g, back, color, pattern);
  // Fangs, then the gun between them.
  for (const side of SIDES)
    plate(
      g,
      [
        [13, side * 3.4],
        [18.4, side * 5],
        [13, side * 6.6],
      ],
      ART.white,
      1.5,
    );
  box(g, [8 - recoil, -2.8, 13, 5.6, 1.4], color, 1.9);
  box(g, [19 - recoil, -4.4, 5.4, 8.8, 1.6], ART.armour, 1.9);
  lines(g, [[21.8 - recoil, -2, 21.8 - recoil, 2]], OUTLINE, 1.4);
  for (const side of SIDES) {
    // Horns.
    g.beginPath();
    g.moveTo(3.4, side * 9);
    g.quadraticCurveTo(-1, side * 15.6, -9, side * 15);
    g.quadraticCurveTo(-4, side * 12.4, -2.6, side * 7);
    g.closePath();
    paint(g, ART.white, 1.8);
  }
  body(g, head, color, pattern);
  for (const side of SIDES) {
    dot(g, 12, side * 2, 0.9, OUTLINE);
    slantedEye(g, 5.4, side * 5.4, 4.2, Math.atan2(-side * 0.85, -1), 1.15);
    paint(g, pose.dead ? ART.white : ART.flash, 1.8);
    if (pose.dead) continue;
    oval(g, 7.2, side * 5.5, 1.9, 1.05);
    paint(g, OUTLINE);
  }
  if (pose.dead) {
    cross(g, -5.6, 3.8, inkOn(color));
    return;
  }
  const emblem = isEmblem(pattern);
  for (const [x, r] of [
    [-14.2, 2.6],
    [-9, 3.8],
    [-2.6, 4.6],
  ] as const) {
    if (emblem && x > -14) continue; // it needs the room
    plate(
      g,
      [
        [x + r * 0.8, -r * 0.9],
        [x + r * 0.25, 0],
        [x + r * 0.8, r * 0.9],
        [x - r * 1.15, 0],
      ],
      trim,
      1.6,
    );
  }
  if (emblem) paintEmblem(g, pattern, trim, -4.6);
};

/** A war elephant: its trunk is the gun. */
const elephant: Painter = (g, color, pose) => {
  const pattern = pose.look?.pattern ?? "plain";
  const k = pose.flash ? 3 : 0;
  const driven = pose.tread ?? 0;
  const wag = Math.sin(driven * 0.2) * 2.2;
  const flap = Math.sin(driven * 0.16) * 1.3;
  const trim = trimFor(color);
  const back = () => {
    oval(g, -8.4, 0, 8.8, 9.4);
  };
  const head = () => {
    oval(g, 2.8, 0, 8.4, 8.6);
  };
  const ear = (side: number, n: number) => () => {
    const curve = (...p: [number, number, number, number, number, number]) => {
      g.bezierCurveTo(p[0], side * p[1], p[2], side * p[3], p[4], side * p[5]);
    };
    g.beginPath();
    g.moveTo(5.6 - n, side * (5.4 + n * 0.6));
    curve(
      8 - n + flap * 0.4,
      12 - n * 0.3,
      4 - n * 0.6 + flap,
      18 - n * 1.2,
      flap - 2.4,
      17.6 - n * 1.2,
    );
    curve(n - 8.4 + flap, 17 - n, n - 9 + flap * 0.6, 9.6 + n * 0.2, n * 0.6 - 3, 5 + n * 0.6);
    g.closePath();
  };
  const trunk = () => {
    g.beginPath();
    g.moveTo(8 - k, -4.3);
    g.quadraticCurveTo(14 - k, -3.3, 19.4 - k, -2.9);
    g.quadraticCurveTo(21 - k, -4.4, 23.6 - k, -4);
    g.quadraticCurveTo(25 - k, 0, 23.6 - k, 4);
    g.quadraticCurveTo(21 - k, 4.4, 19.4 - k, 2.9);
    g.quadraticCurveTo(14 - k, 3.3, 8 - k, 4.3);
    g.closePath();
  };
  const tusk = (side: number) => () => {
    g.beginPath();
    g.moveTo(7.6, side * 7.6);
    g.quadraticCurveTo(15, side * 12.9, 20.2, side * 7.7);
    g.quadraticCurveTo(14.6, side * 7.8, 10.4, side * 3.2);
    g.closePath();
  };

  lines(g, [[-15.6, 0, -20.4, wag]], ART.white, 7);
  rim(g, [
    () => {
      g.beginPath();
      g.roundRect(-15, -14.6, 27, 29.2, 6);
    },
    ...[back, head, trunk],
    ...SIDES.flatMap((side) => [ear(side, 0), tusk(side)]),
  ]);
  lines(g, [[-15.6, 0, -20.4, wag]], OUTLINE, 2.4);
  dot(g, -20.4, wag, 1.7, OUTLINE);
  tracks(g, [-15, 27, 7.4, 3.6, 14.6], [ART.tread, ART.treadLine], driven);
  body(g, back, color, pattern);
  // The armour on the back makes room for whatever else is worn there.
  if (!pose.dead && pattern === "plain")
    for (const x of [-14, -9.6])
      for (const side of SIDES) {
        box(g, [x, side * 3.5 - 2.9, 3.8, 5.8, 1], ART.armour, 1.5);
        dot(g, x + 1.9, side * 3.5, 0.8, trim);
      }
  for (const side of SIDES) {
    body(g, ear(side, 0), color, "plain");
    ear(side, 2.6)();
    paint(g, tint(color, 0.45));
  }
  for (const side of SIDES) {
    tusk(side)();
    paint(g, ART.white, 1.6);
  }
  body(g, trunk, color, "plain");
  for (const x of [11.6, 14.6, 17.4]) {
    const half = 1.9 - (x - 11) * 0.06;
    lines(g, [[x - k, -half, x - k, half]], shade(color, 0.6), 1.3);
  }
  for (const side of SIDES) dot(g, 22.4 - k, side * 1.5, 0.85, OUTLINE);
  body(g, head, color, pattern);
  plate(g, BROW, ART.armour, 1.7);
  dot(g, 1.2, 0, 2, trim, 1.3);
  for (const side of SIDES) {
    slantedEye(g, 6.2, side * 5, 2.9, Math.atan2(-side * 0.8, -1), 1.1);
    paint(g, ART.white, 1.5);
    if (!pose.dead) dot(g, 7.2, side * 4.9, 1.25, OUTLINE);
  }
  if (pose.dead) cross(g, -9.6, 4, inkOn(color));
  else if (isEmblem(pattern)) paintEmblem(g, pattern, trim, -9.6);
};
/** The plate on the forehead of the elephant. */
const BROW: readonly Point[] = [
  [-3.6, -3.4],
  [2, -4.6],
  [7.6, 0],
  [2, 4.6],
  [-3.6, 3.4],
];

const MODELS: Record<Look["model"], Painter> = { plain: steel, crab, cat, dino, elephant };
/** Where the muzzle flash of each model sits. */
const FLASH_X: Record<Look["model"], number> = {
  plain: 33,
  crab: 30,
  cat: 30,
  dino: 32,
  elephant: 31,
};

/** Draw a tank at the origin, facing +x. */
export function paintTank(g: Ctx, color: string, pose: TankPose = {}): void {
  const model = pose.look?.model ?? "plain";
  g.lineJoin = g.lineCap = "round";
  MODELS[model](g, color, pose);
  if (!pose.flash) return;
  const x = FLASH_X[model];
  spikes(g, x, 0, 5, 8.5, 4, Math.PI / 2);
  paint(g, ART.flash, 1.7);
  dot(g, x - 1, 0, 2.6, ART.flame);
}
