import type { Look } from "@tank/protocol";
import { ART } from "../theme.ts";
import { colorDistance, trimFor } from "./color.ts";
import { tone } from "./maps/tones.ts";
import {
  isEmblem,
  paintEmblem,
  paintPattern,
  plate,
  SPOTS,
  trace,
  TREAD_GAP,
  type Painter,
  type Pattern,
  type Point,
  type TankPose,
} from "./model.ts";
import { box, dot, lines, OUTLINE, paint, shade, tint, type Ctx } from "./shapes.ts";
import { paintBurns, Stand, type Layer, type Trace } from "./solid.ts";
import { steel } from "./steel.ts";

/** Marks of lost lives on the back of an animal. */
const BURNS = [
  [-9, 3.6, 3],
  [-5, -5.6, 2.8],
  [-12, -2.4, 2.4],
  [-2, 6.2, 2.4],
] as const;

/** Dots all over, as every animal hides another part of its back. */
const ANIMAL_SPOTS: typeof SPOTS = {
  camo: SPOTS.camo,
  dots: [-13, -9, -5, -1, 3, 7, 11].flatMap((x, i) =>
    (i % 2 ? [-9.6, -4.8, 0, 4.8, 9.6] : [-7.2, -2.4, 2.4, 7.2]).map((y) => [x, y, 1.35] as const),
  ),
};
const SIDES = [-1, 1] as const;
const RIM = 6.5;
/** Heights above the ground: the tracks, and the guns from where to where. */
const TRACK = 5;
const GUN = [6, 9] as const;

function oval(g: Ctx, x: number, y: number, rx: number, ry: number, rotation = 0): void {
  g.beginPath();
  g.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
}

/** The white rim that lifts the animal off the grass, around every part of it. */
function rim(g: Ctx, stand: Stand, parts: readonly Layer[]): void {
  for (const [part, low, high] of parts)
    for (const z of stand.solid ? [low, high] : [0])
      stand.at(z, () => {
        part();
        paint(g, ART.white, RIM, ART.white);
      });
}

/** A part of the animal, darker along its lower edge, with the pattern of the tank on it. */
function body(g: Ctx, stand: Stand, layer: Layer, color: string, pattern: Pattern): void {
  const [part, , high] = layer;
  if (stand.solid) {
    stand.sides(layer, color);
    stand.top(layer, color);
    stand.at(high, () => {
      paintPattern(g, pattern, color, part, ANIMAL_SPOTS);
      part();
      paint(g, null, 1, tone(color, -0.5));
    });
    return;
  }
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

/** A part in one plain colour, `side` where it is upright. */
function piece(
  g: Ctx,
  stand: Stand,
  layer: Layer,
  [top, side]: readonly [string, string],
  width: number,
): void {
  stand.sides(layer, side, width * 2);
  stand.at(layer[2], () => {
    layer[0]();
    paint(g, top, stand.solid ? width * 0.7 : width);
  });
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
  stand: Stand,
  [x, w, h, r, outer]: readonly [number, number, number, number, number],
  [fill, line]: readonly [string, string],
  driven: number,
): void {
  // What is between them, in the dark.
  if (stand.solid)
    stand.at(TRACK - 1, () => {
      box(g, [x + 1, 2 - outer, w - 2, 2 * outer - 4, 3], OUTLINE);
    });
  for (const y of [-outer, outer - h]) {
    const belt = () => {
      g.beginPath();
      g.roundRect(x, y, w, h, r);
    };
    piece(g, stand, [belt, 0, TRACK], [fill, fill], 2);
    stand.at(TRACK, () => {
      g.save();
      g.beginPath();
      g.roundRect(x + 1, y + 1, w - 2, h - 2, r);
      g.clip();
      for (let i = x + (driven % TREAD_GAP); i < x + w; i += TREAD_GAP)
        lines(g, [[i, y + 2, i, y + h - 2]], line, 1.7);
      g.restore();
    });
  }
}

/** A short round gun that starts at `x`. */
function softGun(g: Ctx, stand: Stand, x: number, length: number, color: string): void {
  const barrel = () => {
    g.beginPath();
    g.roundRect(x, -3, length, 6, 2.6);
  };
  const muzzle = () => {
    g.beginPath();
    g.roundRect(x + length - 3, -4.2, 5.4, 8.4, 2.7);
  };
  const trim = trimFor(color);
  piece(g, stand, [barrel, ...GUN], [color, color], 1.9);
  stand.at(GUN[1], () => {
    lines(g, [[x + 3, -1, x + length - 4, -1]], tint(color, 0.6), 1.4);
  });
  piece(g, stand, [muzzle, ...GUN], [trim, trim], 1.9);
}

const softGunRim = (g: Ctx, x: number): Layer => [
  () => {
    g.beginPath();
    g.roundRect(x, -4.2, 15.6, 8.4, 3);
  },
  ...GUN,
];

/** Around the middle of the tank: first what is behind it, for the viewer, and then the rest. */
function around(
  stand: Stand,
  parts: readonly (readonly [x: number, y: number, draw: () => void])[],
  middle: () => void,
): void {
  for (const [x, y, draw] of parts) if (!stand.isNear(x, y)) draw();
  middle();
  for (const [x, y, draw] of parts) if (stand.isNear(x, y)) draw();
}

/** Where the side of a head begins: the back hides the lower part when the animal looks away. */
const chin = (stand: Stand, low: number, back: number) => low + (back - low) * stand.away;

const crab: Painter = (g, color, pose) => {
  const stand = new Stand(g, pose.turn);
  const pattern = pose.look?.pattern ?? "plain";
  const recoil = 2.5 * (pose.kick ?? 0);
  // The claws snap shut with every shot.
  const gap = pose.kick ? 0.1 : 0.42;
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
  const claw = (side: number) => () => {
    g.beginPath();
    g.arc(12.6, side * 10.6, 4.9, gap, Math.PI * 2 - gap);
    g.lineTo(12, side * 10.6);
    g.closePath();
  };
  rim(g, stand, [
    [
      () => {
        g.beginPath();
        g.roundRect(-14, -15.4, 22, 30.8, 6);
      },
      ...([0, TRACK] as const),
    ],
    softGunRim(g, 7 - recoil),
    [shell, 3, 11],
    ...SIDES.map((side): Layer => [
      () => {
        oval(g, 12.6, side * 10.6, 4.9, 4.9);
      },
      ...([5, 8] as const),
    ]),
  ]);
  tracks(g, stand, [-14, 22, 7.6, 3.8, 15.2], [ART.belt, ART.beltLine], pose.tread ?? 0);
  const arm = (side: number) => () => {
    const y = side * 10.6;
    stand.at(6, () => {
      lines(g, [[4, side * 9, 9.6, y]], OUTLINE, 5);
      lines(g, [[4, side * 9, 9.6, y]], color, 1.8);
    });
    piece(g, stand, [claw(side), 5, 8], [color, color], 2);
    stand.at(8, () => {
      dot(g, 11.2, y - 1.9, 1, light);
    });
  };
  around(
    stand,
    [
      [12, -10, arm(-1)],
      [12, 10, arm(1)],
      [
        ...([12, 0] as const),
        () => {
          softGun(g, stand, 7 - recoil, 13, color);
        },
      ],
    ],
    () => {
      body(g, stand, [shell, 3, 11], color, pattern);
    },
  );
  stand.at(11, () => {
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
    paintBurns(g, BURNS.slice(0, hurtOf(pose)));
  });
};

/** Marks to show; none on a flat picture. */
const hurtOf = ({ turn, hurt = 0 }: TankPose) => (turn === undefined ? 0 : hurt * 2);

/** Outline colour, or a light one where that would drown. */
const inkOn = (color: string): string =>
  colorDistance(color, OUTLINE) < INK_MIN_DISTANCE ? ART.beltLine : OUTLINE;
const INK_MIN_DISTANCE = 80;

const cat: Painter = (g, color, pose) => {
  const stand = new Stand(g, pose.turn);
  const pattern = pose.look?.pattern ?? "plain";
  const recoil = 2.5 * (pose.kick ?? 0);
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

  const headLow = chin(stand, 3, 9);
  stand.at(5, () => {
    tail(ART.white, 10.8);
  });
  rim(g, stand, [
    softGunRim(g, 8 - recoil),
    [back, 2, 9],
    [head, 3, 12],
    ...paws.map((paw): Layer => [paw, 0, 4]),
    ...SIDES.map((side): Layer => [ear(side, 0), 9, 13]),
  ]);
  stand.at(5, () => {
    tail(OUTLINE, 6.4);
    tail(color, 3);
    dot(g, -16.4, wag - 8.6, 1.6, ART.white);
  });
  for (const paw of paws) piece(g, stand, [paw, 0, 4], [ART.white, ART.trimAlt], 2);
  const gun = () => {
    softGun(g, stand, 9 - recoil, 11, color);
  };
  const earOf = (side: number) => () => {
    piece(g, stand, [ear(side, 0), 9, 13], [color, color], 2);
    stand.at(13, () => {
      ear(side, 2.3)();
      paint(g, ART.blush);
    });
  };
  if (!stand.isNear(1, 0)) gun();
  body(g, stand, [back, 2, 9], color, pattern);
  around(
    stand,
    [
      [0, -12, earOf(-1)],
      [0, 12, earOf(1)],
    ],
    () => {
      body(g, stand, [head, headLow, 12], color, pattern);
    },
  );
  if (stand.isNear(1, 0)) gun();
  stand.at(12, () => {
    catFace(g, color, pose, head);
  });
};

/** On top of its head, which `head` traces. */
function catFace(g: Ctx, color: string, pose: TankPose, head: Trace): void {
  const pattern = pose.look?.pattern ?? "plain";
  // Muzzle.
  g.save();
  head();
  g.clip();
  oval(g, 10.4, 0, 4.6, 5.4);
  paint(g, ART.white);
  g.restore();
  head();
  paint(g, null, pose.turn === undefined ? 2 : 1);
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
  paintBurns(g, BURNS.slice(1, 1 + hurtOf(pose) / 2));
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
}

/** Trace a round eye with a piece cut off at angle `cut`, which is what makes it angry. */
function slantedEye(g: Ctx, x: number, y: number, r: number, cut: number, half: number): void {
  g.beginPath();
  g.arc(x, y, r, cut + half, cut - half + Math.PI * 2);
  g.closePath();
}

const dino: Painter = (g, color, pose) => {
  const stand = new Stand(g, pose.turn);
  const pattern = pose.look?.pattern ?? "plain";
  const recoil = 3.5 * (pose.kick ?? 0);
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
  const barrel = () => {
    g.beginPath();
    g.roundRect(8 - recoil, -2.8, 13, 5.6, 1.4);
  };
  const muzzle = () => {
    g.beginPath();
    g.roundRect(19 - recoil, -4.4, 5.4, 8.8, 1.6);
  };
  const horn = (side: number) => () => {
    g.beginPath();
    g.moveTo(3.4, side * 9);
    g.quadraticCurveTo(-1, side * 15.6, -9, side * 15);
    g.quadraticCurveTo(-4, side * 12.4, -2.6, side * 7);
    g.closePath();
  };
  rim(g, stand, [
    [
      () => {
        g.beginPath();
        g.roundRect(-14, -15.2, 27, 30.4, 5);
      },
      ...([0, TRACK] as const),
    ],
    [
      () => {
        g.beginPath();
        g.roundRect(8 - recoil, -4.4, 17, 8.8, 3);
      },
      ...([6, 10] as const),
    ],
    [back, 3, 9],
    [head, 4, 12],
  ]);
  tracks(g, stand, [-14, 27, 7.4, 3.6, 15.2], [ART.tread, ART.treadLine], driven);
  body(g, stand, [back, 3, 9], color, pattern);
  // Fangs, then the gun between them.
  const mouth = () => {
    for (const side of SIDES) {
      const fang = () => {
        trace(g, [
          [13, side * 3.4],
          [18.4, side * 5],
          [13, side * 6.6],
        ]);
      };
      piece(g, stand, [fang, 6, 8], [ART.white, ART.trimAlt], 1.5);
    }
    piece(g, stand, [barrel, 6, 10], [color, color], 1.9);
    piece(g, stand, [muzzle, 6, 10], [ART.armour, ART.armour], 1.9);
    stand.at(10, () => {
      lines(g, [[21.8 - recoil, -2, 21.8 - recoil, 2]], OUTLINE, 1.4);
    });
  };
  const hornOf = (side: number) => () => {
    piece(g, stand, [horn(side), 9, 12], [ART.white, ART.trimAlt], 1.8);
  };
  around(
    stand,
    [
      [1, 0, mouth],
      [0, -12, hornOf(-1)],
      [0, 12, hornOf(1)],
    ],
    () => {
      body(g, stand, [head, chin(stand, 4, 9), 12], color, pattern);
    },
  );
  stand.at(12, () => {
    for (const side of SIDES) {
      dot(g, 12, side * 2, 0.9, OUTLINE);
      slantedEye(g, 5.4, side * 5.4, 4.2, Math.atan2(-side * 0.85, -1), 1.15);
      paint(g, pose.dead ? ART.white : ART.flash, 1.8);
      if (pose.dead) continue;
      oval(g, 7.2, side * 5.5, 1.9, 1.05);
      paint(g, OUTLINE);
    }
  });
  if (pose.dead) {
    cross(g, -5.6, 3.8, inkOn(color));
    return;
  }
  stand.at(9, () => {
    paintBurns(g, BURNS.slice(0, hurtOf(pose)));
  });
  const emblem = isEmblem(pattern);
  for (const [x, r, high] of [
    [-14.2, 2.6, 11],
    [-9, 3.8, 12],
    [-2.6, 4.6, 14],
  ] as const) {
    if (emblem && x > -14) continue; // it needs the room
    const spike = () => {
      trace(g, [
        [x + r * 0.8, -r * 0.9],
        [x + r * 0.25, 0],
        [x + r * 0.8, r * 0.9],
        [x - r * 1.15, 0],
      ]);
    };
    piece(g, stand, [spike, high - 2, high], [trim, trim], stand.solid ? 1.2 : 1.6);
  }
  if (emblem)
    stand.at(10, () => {
      paintEmblem(g, pattern, trim, -4.6);
    });
};

/** A war elephant: its trunk is the gun. */
const elephant: Painter = (g, color, pose) => {
  const stand = new Stand(g, pose.turn);
  const pattern = pose.look?.pattern ?? "plain";
  const k = 3 * (pose.kick ?? 0);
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

  stand.at(5, () => {
    lines(g, [[-15.6, 0, -20.4, wag]], ART.white, 7);
  });
  rim(g, stand, [
    [
      () => {
        g.beginPath();
        g.roundRect(-15, -14.6, 27, 29.2, 6);
      },
      ...([0, TRACK] as const),
    ],
    [back, 3, 11],
    [head, 4, 13],
    [trunk, 6, 9],
    ...SIDES.flatMap((side): Layer[] => [
      [ear(side, 0), 8, 11],
      [tusk(side), 5, 7],
    ]),
  ]);
  stand.at(5, () => {
    lines(g, [[-15.6, 0, -20.4, wag]], OUTLINE, 2.4);
    dot(g, -20.4, wag, 1.7, OUTLINE);
  });
  tracks(g, stand, [-15, 27, 7.4, 3.6, 14.6], [ART.tread, ART.treadLine], driven);
  body(g, stand, [back, 3, 11], color, pattern);
  // The armour on the back makes room for whatever else is worn there.
  if (!pose.dead && pattern === "plain")
    stand.at(11, () => {
      for (const x of [-14, -9.6])
        for (const side of SIDES) {
          box(g, [x, side * 3.5 - 2.9, 3.8, 5.8, 1], ART.armour, 1.5);
          dot(g, x + 1.9, side * 3.5, 0.8, trim);
        }
    });
  stand.at(11, () => {
    paintBurns(g, BURNS.slice(0, hurtOf(pose)));
  });
  const earOf = (side: number) => () => {
    body(g, stand, [ear(side, 0), 8, 11], color, "plain");
    stand.at(11, () => {
      ear(side, 2.6)();
      paint(g, tint(color, 0.45));
    });
  };
  const nose = () => {
    for (const side of SIDES) piece(g, stand, [tusk(side), 5, 7], [ART.white, ART.trimAlt], 1.6);
    body(g, stand, [trunk, 6, 9], color, "plain");
    stand.at(9, () => {
      for (const x of [11.6, 14.6, 17.4]) {
        const half = 1.9 - (x - 11) * 0.06;
        lines(g, [[x - k, -half, x - k, half]], shade(color, 0.6), 1.3);
      }
      for (const side of SIDES) dot(g, 22.4 - k, side * 1.5, 0.85, OUTLINE);
    });
  };
  around(
    stand,
    [
      [0, -12, earOf(-1)],
      [0, 12, earOf(1)],
      [1, 0, nose],
    ],
    () => {
      body(g, stand, [head, chin(stand, 4, 11), 13], color, pattern);
    },
  );
  stand.at(13, () => {
    plate(g, BROW, ART.armour, 1.7);
    dot(g, 1.2, 0, 2, trim, 1.3);
    for (const side of SIDES) {
      slantedEye(g, 6.2, side * 5, 2.9, Math.atan2(-side * 0.8, -1), 1.1);
      paint(g, ART.white, 1.5);
      if (!pose.dead) dot(g, 7.2, side * 4.9, 1.25, OUTLINE);
    }
  });
  if (pose.dead) cross(g, -9.6, 4, inkOn(color));
  else if (isEmblem(pattern))
    stand.at(11, () => {
      paintEmblem(g, pattern, trim, -9.6);
    });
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

/** Draw a tank at the origin, facing +x. */
export function paintTank(g: Ctx, color: string, pose: TankPose = {}): void {
  g.lineJoin = g.lineCap = "round";
  MODELS[pose.look?.model ?? "plain"](g, color, pose);
}
