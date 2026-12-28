import { powerup, type PowerupId, type TeamId } from "@tank/core";
import { ART, CONFETTI, TEAM_COLORS } from "../theme.ts";
import { PLAIN_LOOK, type Look } from "@tank/protocol";
import { box, dot, lines, paint, shade, spikes, type Ctx } from "./shapes.ts";
import { paintTank } from "./tanks.ts";
import { drawText } from "./text.ts";

/** A heart around the origin, about `2 r` wide. */
export function traceHeart(g: Ctx, r: number): void {
  g.beginPath();
  g.moveTo(0, r);
  g.bezierCurveTo(-r * 1.6, -r * 0.1, -r * 0.9, -r * 1.2, 0, -r * 0.4);
  g.bezierCurveTo(r * 0.9, -r * 1.2, r * 1.6, -r * 0.1, 0, r);
  g.closePath();
}

/** One print of a track, around the origin and facing +x. */
export function paintTrack(g: Ctx, style: Look["track"], color: string): void {
  g.fillStyle = color;
  if (style === "plain") g.fillRect(-1.5, -2.75, 3, 5.5);
  else if (style === "hearts") {
    g.rotate(Math.PI / 2);
    traceHeart(g, 3.4);
    g.fill();
  } else if (style === "stars") {
    spikes(g, 0, 0, 5, 4, 1.8, 0);
    g.fill();
  } else {
    dot(g, -1, 0, 2.3, color);
    for (const y of [-2.6, 0, 2.6]) dot(g, 2.4 - Math.abs(y) * 0.3, y, 1.1, color);
  }
}

function fillPath(g: Ctx, d: string, color: string): void {
  g.fillStyle = color;
  g.fill(new Path2D(d));
}

function stroke(g: Ctx, d: string): void {
  g.strokeStyle = ART.white;
  g.lineWidth = 1.8;
  g.stroke(new Path2D(d));
}

const SYMBOLS: Record<PowerupId, (g: Ctx) => void> = {
  shield: (g) => {
    fillPath(g, "M0 -6.5L5.5 -4.5V.5C5.5 4 2.5 6 0 7C-2.5 6 -5.5 4 -5.5 .5V-4.5Z", ART.white);
    fillPath(g, "M0 -4V4.6C-1.8 3.8 -3.4 2.5 -3.4 .3V-2.8Z", "rgba(56,168,255,.5)");
  },
  rapid: (g) => {
    fillPath(g, "M1.8 -7L-4.5 1H-.6L-1.8 7L4.5 -1.5H.7Z", ART.white);
  },
  speed: (g) => {
    g.strokeStyle = ART.white;
    g.lineWidth = 1.7;
    g.stroke(
      new Path2D(
        "M-6 -3.2H2A2 2 0 1 0 .2 -5.6M-4 0H4.4A2.2 2.2 0 1 1 2.6 3.2M-6 3.2H-.5A1.7 1.7 0 1 1 -1.8 5.6",
      ),
    );
  },
  mine: (g) => {
    dot(g, 0, 1, 4.8, ART.white);
    lines(g, [[2.5, -3, 4.5, -5.5]], ART.white, 1.9);
    dot(g, 5.5, -6.2, 1.4, ART.fuse);
  },
  missile: (g) => {
    g.save();
    g.rotate(Math.PI / 4);
    fillPath(
      g,
      "M0 -7.5C2.6 -5 2.6 -1 2.3 3H-2.3C-2.6 -1 -2.6 -5 0 -7.5ZM-2.3 .5L-4.6 4H-2.3ZM2.3 .5L4.6 4H2.3Z",
      ART.white,
    );
    fillPath(g, "M-1.3 4H1.3L0 7.2Z", ART.fuse);
    dot(g, 0, -2.6, 1.1, powerup("missile").color);
    g.restore();
  },
  scatter: (g) => {
    lines(
      g,
      [
        [-5, 0, 0, 0],
        [-5, 0, -0.8, -3],
        [-5, 0, -0.8, 3],
      ],
      ART.white,
      1.7,
    );
    for (const [x, y] of [
      [4.6, 0],
      [3, -5],
      [3, 5],
    ] as const)
      dot(g, x, y, 1.9, ART.white);
  },
  reverse: (g) => {
    stroke(g, "M4.6 -3.6A6 6 0 1 0 5.8 2M4.9 -7.2V-3.4H1.1");
  },
  spinner: (g) => {
    stroke(
      g,
      "M-5.4 -1.6A5.6 5.6 0 0 1 4.4 -3.6M4.8 -7V-3.3H1.1M5.4 1.6A5.6 5.6 0 0 1 -4.4 3.6M-4.8 7V3.3H-1.1",
    );
  },
  lock: (g) => {
    dot(g, 0, 0, 4.4, null, 1.8, ART.white);
    stroke(g, "M0 -7.2V-3.2M0 7.2V3.2M-7.2 0H-3.2M7.2 0H3.2");
  },
  heart: (g) => {
    traceHeart(g, 6.4);
    g.fillStyle = ART.white;
    g.fill();
  },
};

/** The mark of a side: a triangle or a square, readable without its colour. */
export function paintTeam(g: Ctx, side: TeamId, r: number, line: string = ART.white): void {
  g.lineJoin = "round";
  g.beginPath();
  if (side === "A") {
    g.moveTo(0, -r);
    g.lineTo(r, r * 0.8);
    g.lineTo(-r, r * 0.8);
    g.closePath();
  } else g.rect(-r * 0.8, -r * 0.8, r * 1.6, r * 1.6);
  paint(g, TEAM_COLORS[side], r * 0.55, line);
}

/** A flag on its pole; the origin is the foot of the pole. */
export function paintFlag(g: Ctx, side: TeamId, wave = 0): void {
  g.lineCap = g.lineJoin = "round";
  lines(g, [[0, 0, 0, -30]], ART.outline, 6);
  lines(g, [[0, 0, 0, -30]], ART.white, 2.6);
  g.beginPath();
  g.moveTo(1, -30);
  g.quadraticCurveTo(12, -34 + wave, 25, -28 + wave);
  g.lineTo(25, -13 + wave);
  g.quadraticCurveTo(12, -19 + wave, 1, -14);
  g.closePath();
  paint(g, TEAM_COLORS[side], 2.4);
  g.save();
  g.translate(12.5, -23 + wave * 0.6);
  paintTeam(g, side, 4.6);
  g.restore();
}

/** Draw a power-up box centred on the origin. */
export function paintPowerup(g: Ctx, id: PowerupId): void {
  const { color } = powerup(id);
  g.lineJoin = g.lineCap = "round";
  box(g, [-13, -13, 26, 28, 8], shade(color, 0.72), 2);
  box(g, [-13, -13, 26, 25, 8], color, 2);
  lines(g, [[-8.5, -9.5, 2, -9.5]], "rgba(255,255,255,.75)", 2.6);
  dot(g, 6.5, -9.5, 1.3, "rgba(255,255,255,.75)");
  SYMBOLS[id](g);
}

/** A box with unknown contents, for ghosts. */
function paintGift(g: Ctx): void {
  g.lineJoin = g.lineCap = "round";
  box(g, [-13, -13, 26, 28, 8], shade(ART.gold, 0.72), 2);
  box(g, [-13, -13, 26, 25, 8], ART.gold, 2);
  drawText(g, "?", 0, 1.5, 21, ART.white, 5);
}

/* ---------- The same drawings as images, for the HTML around the canvas ---------- */

const cache = new Map<string, string>();
function picture(key: string, w: number, h: number, scale: number, draw: (g: Ctx) => void): string {
  let url = cache.get(key);
  if (url === undefined) {
    const canvas = document.createElement("canvas");
    canvas.width = w * scale;
    canvas.height = h * scale;
    // It is read right away: getting it back from the GPU would hold up the game.
    const g = canvas.getContext("2d", { willReadFrequently: true });
    if (!g) return "";
    g.scale(scale, scale);
    g.translate(w / 2, h / 2);
    draw(g);
    url = canvas.toDataURL();
    cache.set(key, url);
  }
  return url;
}

export const tankPicture = (
  color: string,
  dead = false,
  scale = 4,
  look: Look = PLAIN_LOOK,
): string =>
  picture(
    `tank ${color} ${String(dead)} ${scale} ${look.model} ${look.pattern}`,
    60,
    42,
    scale,
    (g) => {
      paintTank(g, color, { dead, look });
    },
  );
export const trackPicture = (style: Look["track"]): string =>
  picture(`track ${style}`, 40, 28, 3, (g) => {
    for (const x of [-12, -4, 4, 12])
      for (const y of [-6, 6]) {
        g.save();
        g.translate(x, y);
        paintTrack(g, style, ART.trackSample);
        g.restore();
      }
  });
/** Square picture that can spin inside its box. */
export const heroPicture = (color: string, look: Look): string =>
  picture(`hero ${color} ${look.model} ${look.pattern}`, 60, 60, 10, (g) => {
    paintTank(g, color, { look });
  });
export const powerupPicture = (id: PowerupId): string =>
  picture(`powerup ${id}`, 30, 32, 4, (g) => {
    g.translate(0, -1);
    paintPowerup(g, id);
  });
export const giftPicture = (): string =>
  picture("gift", 30, 32, 4, (g) => {
    g.translate(0, -1);
    paintGift(g);
  });
export const starPicture = (): string =>
  picture("star", 28, 28, 3, (g) => {
    g.lineJoin = "round";
    spikes(g, 0, 0, 5, 11, 5.3, 0);
    paint(g, ART.gold, 2.4);
  });
export const teamPicture = (side: TeamId): string =>
  picture(`team ${side}`, 24, 24, 3, (g) => {
    paintTeam(g, side, 8, ART.outline);
  });
export const flagPicture = (side: TeamId): string =>
  picture(`flag ${side}`, 34, 40, 3, (g) => {
    g.translate(-12, 17);
    paintFlag(g, side);
  });
export const boomPicture = (style: Look["boom"] = "plain"): string =>
  picture(`boom ${style}`, 28, 28, 3, (g) => {
    g.lineJoin = "round";
    if (style === "confetti")
      CONFETTI.forEach((color, i) => {
        dot(g, Math.cos(i * 1.257) * 8, Math.sin(i * 1.257) * 8, 2.8, color, 1.4);
      });
    else if (style === "hearts") {
      traceHeart(g, 9);
      paint(g, ART.burst, 2.2);
    } else if (style === "stars") {
      spikes(g, 0, 0, 5, 11, 5.3, -Math.PI / 2);
      paint(g, ART.flash, 2.2);
    } else {
      spikes(g, 0, 0, 8, 12, 6.6, 0);
      paint(g, ART.burst, 2.2);
    }
  });
