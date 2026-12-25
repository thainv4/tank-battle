import { SCENERY } from "../../theme.ts";
import { box, dot, ellipse, polyline, type Ctx } from "../shapes.ts";
import { hash } from "./noise.ts";
import { solid } from "./solids.ts";
import { tone } from "./tones.ts";

const FULL = Math.PI * 2;

/** What grows and stands around the arena. `s` is the size, `q` from 0 to 1 varies the shape. */
export function tree(g: Ctx, x: number, y: number, s: number, q: number, color: string): void {
  box(g, [x - s * 0.11, y - s * 0.5, s * 0.22, s * 0.62, 3], SCENERY.trunk);
  const top = y - s * 0.75;
  /** A ring of `n` leafy balls around a point that is off by `dx`, `dy`. */
  const crown = (n: number, reach: number, r: number, dx: number, dy: number, by: number) => {
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * FULL + q * 6;
      const [cx, cy] = [
        x + dx * s + Math.cos(a) * reach * s,
        top + dy * s + Math.sin(a) * reach * s * 0.86,
      ];
      g.moveTo(cx + r * s, cy);
      g.arc(cx, cy, r * s * (0.86 + hash(i, Math.floor(q * 99)) * 0.3), 0, FULL);
    }
    g.fillStyle = tone(color, by);
    g.fill();
  };
  crown(10, 0.62, 0.36, 0, 0.06, -0.68);
  crown(10, 0.58, 0.35, 0, 0, -0.4);
  dot(g, x, top, s * 0.6, tone(color, -0.4));
  crown(8, 0.42, 0.33, -0.09, -0.12, -0.12);
  dot(g, x - s * 0.1, top - s * 0.12, s * 0.42, tone(color, -0.12));
  crown(6, 0.25, 0.22, -0.2, -0.27, 0.12);
  crown(4, 0.1, 0.12, -0.3, -0.4, 0.34);
}

/** `cap`: shade and top of the snow on it. */
export function rock(
  g: Ctx,
  x: number,
  y: number,
  s: number,
  q: number,
  color: string,
  cap?: readonly [shade: string, top: string],
): void {
  const face = (k: number, dx: number, dy: number, fill: string) => {
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * FULL + q;
      const r = s * (0.8 + hash(i, Math.floor(q * 88)) * 0.3) * k;
      g.lineTo(x + dx * s + Math.cos(a) * r, y + dy * s + Math.sin(a) * r * 0.66);
    }
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };
  for (let i = 0; i < 6; i++)
    face(1.04 - i * 0.05, 0, -i * 0.1, tone(color, i ? -0.48 + i * 0.03 : -0.72));
  face(0.76, 0, -0.52, color);
  face(0.5, -0.13, -0.6, tone(color, 0.27));
  if (!cap) return;
  face(0.78, 0, -0.56, cap[0]);
  face(0.6, -0.1, -0.62, cap[1]);
}

export function fern(g: Ctx, x: number, y: number, s: number, q: number, color: string): void {
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI * (0.04 + (i / 8) * 0.92);
    const length = s * (0.8 + hash(i, Math.floor(q * 66)) * 0.4);
    const [dx, dy] = [Math.cos(a) * length, Math.sin(a) * length];
    g.beginPath();
    g.moveTo(x - 1.5, y);
    g.quadraticCurveTo(x + dx * 0.3, y + dy * 0.95, x + dx, y + dy * 0.8);
    g.quadraticCurveTo(x + dx * 0.62, y + dy * 0.5, x + 1.5, y);
    g.fillStyle = tone(color, i % 2 ? -0.32 : 0.05);
    g.fill();
  }
}

/** A mossy stone face. */
export function statue(g: Ctx, x: number, y: number, s: number): void {
  const base = { x: x - s * 0.7, y: y - s * 0.5, w: s * 1.4, h: s * 0.6 };
  solid(g, base, s * 0.25, SCENERY.statueBase);
  const head = { x: x - s * 0.45, y: y - s * 0.55, w: s * 0.9, h: s * 0.4 };
  solid(g, head, s * 1.1, SCENERY.statue, s * 0.25);
  for (const side of [-0.18, 0.18]) dot(g, x + side * s, y - s * 0.8, s * 0.09, SCENERY.carving);
  box(g, [x - s * 0.24, y - s * 0.52, s * 0.48, s * 0.1, 2], SCENERY.carving);
  ellipse(g, x - s * 0.3, y - s * 1.45, s * 0.24, s * 0.13, SCENERY.moss);
}

export function boat(g: Ctx, x: number, y: number, s: number, q: number, color: string): void {
  const hull = (k: number, fill: string) => {
    g.beginPath();
    g.moveTo(-s * k, 0);
    g.quadraticCurveTo(-s * 0.4, -s * 0.52 * k, s * 0.5, -s * 0.36 * k);
    g.quadraticCurveTo(s * 0.9, -s * 0.2, s * 1.15 * k, 0);
    g.quadraticCurveTo(s * 0.9, s * 0.2, s * 0.5, s * 0.36 * k);
    g.quadraticCurveTo(-s * 0.4, s * 0.52 * k, -s * k, 0);
    g.fillStyle = fill;
    g.fill();
  };
  g.save();
  g.translate(x, y);
  g.rotate(q * 1.2 - 0.6);
  hull(1.05, SCENERY.boatEdge);
  hull(0.98, color);
  hull(0.8, SCENERY.boatRim);
  hull(0.7, SCENERY.boatFloor);
  for (const at of [-0.35, 0.05, 0.45])
    box(g, [at * s, -s * 0.31, s * 0.13, s * 0.62, 1], SCENERY.boatSeat);
  g.restore();
}

/** Five blades of grass. */
export function tuft(g: Ctx, x: number, y: number, color: string, s = 5): void {
  for (let i = -2; i <= 2; i++)
    polyline(g, [x + i * 0.9, y, x + i * 2, y - s * (1 - Math.abs(i) * 0.18)], color, 1.3);
}
