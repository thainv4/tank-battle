import { ARENA, CTF, MINE, baseOf, powerup, TEAMS } from "@tank/core";
import type { GameView, Pose } from "../game/view.ts";
import { ART, GLOW, TEAM_COLORS } from "../theme.ts";
import type { Daylight } from "./daytime.ts";
import type { Facing } from "./facing.ts";
import { createSheet, glow, type Region } from "./maps/bake.ts";
import { hash } from "./maps/noise.ts";
import { rgb } from "./maps/tones.ts";
import type { Segment, View } from "./maps/types.ts";
import type { Flash } from "./particles.ts";
import type { Ctx, Segment as Line } from "./shapes.ts";

/** Something that shines for the length of a frame, where it is seen on the screen. */
export interface Lamp {
  x: number;
  y: number;
  r: number;
  color: string;
  /** How bright it is, from 0 to 1. */
  strength: number;
  /** How much of it outshines the daylight. */
  glare: number;
  /** The angle of a headlight; missing = to all sides. */
  beam?: number;
  /** Tanks throw shadows in it, too. */
  blast?: boolean;
}

/** Pixels of the light per pixel of the picture: nothing in it is sharp. */
const DETAIL = 0.3;
/** The many strokes of light are quicker on the CPU than in dozens of trips to the GPU. */
const SMALL = { willReadFrequently: true };
/** Half the angles of the cones that make up a headlight, from its soft edge to the middle. */
const CONES = [0.42, 0.33, 0.25, 0.17] as const;
const QUARTER = Math.PI / 2;
/** How often per second the sunbeams move on: less than a pixel at a time. */
const SUN_RATE = 8;
const HEADLIGHT = { ahead: 17, r: 185 };
/** Half the width of a tank, as far as its shadow in the light of a blast is concerned. */
const HALF = 13;
/** Side of the square around a tank in which a wall can stand in front of it. */
const COVER = 72;

type Game = Pick<GameView, "state">;

/** All that shines in a game right now. `living`: the poses of tanks, as they are seen. */
export function lampsOf(
  { state }: Game,
  living: readonly Pose[],
  flashes: readonly Flash[],
  { at }: Facing,
): Lamp[] {
  const lamps: Lamp[] = living.map(({ x, y, a }) => ({
    ...{ x: x + Math.cos(a) * HEADLIGHT.ahead, y: y + Math.sin(a) * HEADLIGHT.ahead },
    ...{ r: HEADLIGHT.r, color: GLOW.headlight, strength: 0.8, glare: 0.12, beam: a },
  }));
  const add = (p: { x: number; y: number }, r: number, color: string, glare: number) =>
    lamps.push({ ...at(p), r, color, strength: 0.85, glare });
  for (const b of state.bullets) add(b, 78, GLOW.shell, 0.3);
  for (const m of state.missiles) add(m, 95, GLOW.missile, 0.35);
  for (const p of state.pickups) add(p, 58, powerup(p.type).color, 0.22);
  for (const m of state.mines) if (m.age > MINE.armTime) add(m, 40, ART.mineArmed, 0.2);
  if (state.ctf) for (const side of TEAMS) add(baseOf(side), CTF.reach * 2, TEAM_COLORS[side], 0.1);
  for (const f of flashes) {
    const k = f.life / f.max;
    lamps.push({
      ...{ ...at(f), r: f.r, color: GLOW.fire, blast: f.blast },
      ...{ strength: Math.min(1, k * 1.3), glare: f.blast ? 0.62 * k : 0.4 },
    });
  }
  return lamps;
}

/**
 * The light of a low sun, of everything that burns or shines, and the shadows that walls throw in
 * it: a small picture of how bright each spot is, with which the large one is multiplied.
 */
export class Lights {
  private readonly map = createSheet(1, 1, SMALL);
  /** Daylight and sunbeams, which change so slowly that a picture of them lasts for a while. */
  private readonly sun = createSheet(1, 1, SMALL);
  private sunIs = "";
  /** A headlight that points to the right, by its look. */
  private readonly beams = new Map<string, HTMLCanvasElement>();
  /** What is brighter than daylight, added on top. */
  private readonly glare = createSheet(1, 1, SMALL);
  /**
   * All lamps of a frame, side by side: a browser has to finish a sheet and copy it whenever it is
   * painted on after it was shown, so they are all painted before the first of them is shown.
   */
  private readonly sheet = createSheet(1, 1, SMALL);
  /** The walls around each tank, side by side: as they are, and as bright as they are now. */
  private readonly walls = createSheet(1, 1);
  private readonly lit = createSheet(1, 1);

  /**
   * Light up what has been painted so far. `g` draws in world units; `shine`: how much a lamp may
   * outshine the daylight on this map.
   */
  apply(
    g: Ctx,
    view: View,
    walls: readonly Segment[],
    living: readonly Pose[],
    lamps: readonly Lamp[],
    { sky, sunbeam, beams }: Daylight,
    shine: number,
    time: number,
  ): void {
    const { map, glare } = this;
    const [w, h] = [Math.ceil(view.w * DETAIL), Math.ceil(view.h * DETAIL)];
    const k = view.scale * DETAIL;
    for (const { canvas, g } of [map, glare]) {
      if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = "source-over";
      g.clearRect(0, 0, w, h);
      if (g === map.g)
        g.drawImage(this.daylight(view, k, w, h, { sky, sunbeam, beams }, time), 0, 0);
      g.globalCompositeOperation = "lighter";
    }
    const solid = walls.map(({ x, y, flat }): Line =>
      flat ? [x, y, x + ARENA.cell, y] : [x, y, x, y + ARENA.cell],
    );
    const seen = lamps.flatMap((lamp) => {
      const box = boxOf(lamp, view, k, w, h);
      return lamp.strength > 0 && box.w > 0 && box.h > 0 ? [{ lamp, ...box }] : [];
    });
    const { placed, height } = shelve(seen, w);
    const { canvas: sheet, g: s } = this.sheet;
    if (sheet.width !== w || sheet.height < height) [sheet.width, sheet.height] = [w, height];
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.clearRect(0, 0, w, height);
    for (const { lamp, left, top, ...box } of placed) {
      s.save();
      s.beginPath();
      s.rect(left, top, box.w, box.h);
      s.clip();
      s.setTransform(k, 0, 0, k, left - box.x - view.x0 * k, top - box.y - view.y0 * k);
      this.paintLamp(s, lamp, lamp.blast ? [...solid, ...inTheWay(lamp, living)] : solid, k);
      s.restore();
    }
    for (const { g } of [map, glare])
      for (const { lamp, left, top, x, y, w, h } of placed) {
        g.globalAlpha = g === map.g ? 1 : lamp.glare * shine;
        g.drawImage(sheet, left, top, w, h, x, y, w, h);
      }
    for (const { g } of [map, glare]) g.globalAlpha = 1;
    const all = [view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0] as const;
    g.save();
    g.globalCompositeOperation = "multiply";
    g.drawImage(map.canvas, ...all);
    g.globalCompositeOperation = "lighter";
    g.drawImage(glare.canvas, ...all);
    g.restore();
  }

  /**
   * Get the walls around the tanks ready for `drawWalls`, all at once as it is slow to go back and
   * forth between canvases. `picture`: all walls, in full light.
   */
  prepareWalls(view: View, picture: HTMLCanvasElement, living: readonly Pose[]): void {
    const { walls, lit } = this;
    const size = Math.ceil(COVER * view.scale);
    const width = Math.max(1, size * living.length);
    for (const { canvas, g } of [walls, lit]) {
      if (canvas.width < width || canvas.height !== size)
        [canvas.width, canvas.height] = [width, size];
      g.globalCompositeOperation = "source-over";
      g.clearRect(0, 0, canvas.width, size);
    }
    const corners = living.map(({ x, y }) => [
      (x - COVER / 2 - view.x0) * view.scale,
      (y - COVER / 2 - view.y0) * view.scale,
    ]) as [x: number, y: number][];
    for (const [i, [x, y]] of corners.entries())
      walls.g.drawImage(picture, x, y, size, size, i * size, 0, size, size);
    lit.g.drawImage(walls.canvas, 0, 0);
    lit.g.globalCompositeOperation = "multiply";
    const side = size * DETAIL;
    for (const [i, [x, y]] of corners.entries())
      lit.g.drawImage(
        ...([this.map.canvas, x * DETAIL, y * DETAIL, side, side] as const),
        ...([i * size, 0, size, size] as const),
      );
    // Multiplying also paints where there is no wall.
    lit.g.globalCompositeOperation = "destination-in";
    lit.g.drawImage(walls.canvas, 0, 0);
  }

  /** Draw the walls around tank number `i`, as bright as they are now. */
  drawWalls(g: Ctx, view: View, i: number, { x, y }: Pose): void {
    const size = Math.ceil(COVER * view.scale);
    const [left, top, side] = [x - COVER / 2, y - COVER / 2, size / view.scale];
    g.drawImage(this.lit.canvas, i * size, 0, size, size, left, top, side, side);
  }

  private daylight(
    view: View,
    k: number,
    w: number,
    h: number,
    { sky, sunbeam, beams }: Daylight,
    time: number,
  ): HTMLCanvasElement {
    const { canvas, g } = this.sun;
    const now = Math.floor(time * SUN_RATE);
    const is = [w, h, k, view.x0, view.y0, sky, sunbeam, beams, now].join();
    if (is === this.sunIs) return canvas;
    this.sunIs = is;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "source-over";
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    g.setTransform(k, 0, 0, k, -view.x0 * k, -view.y0 * k);
    g.globalCompositeOperation = "lighter";
    paintSunbeams(g, view, sunbeam, beams, now / SUN_RATE);
    return canvas;
  }

  /** The light of one lamp, without what lies in the shadow of a wall. `k`: pixels per unit. */
  private paintLamp(
    g: Ctx,
    { x, y, r, color, strength, beam }: Lamp,
    walls: readonly Line[],
    k: number,
  ): void {
    if (beam === undefined) {
      g.fillStyle = glow(g, x, y, r, color, strength);
      g.fillRect(x - r, y - r, r * 2, r * 2);
    } else {
      const key = [r, color, strength, k].join();
      let picture = this.beams.get(key);
      if (!picture) {
        this.beams.clear(); // of another size
        this.beams.set(key, (picture = paintBeam(r, color, strength, k)));
      }
      g.save();
      g.translate(x, y);
      g.rotate(beam);
      g.drawImage(picture, 0, -r / 2, picture.width / k, picture.height / k);
      g.restore();
    }
    g.globalCompositeOperation = "destination-out";
    g.beginPath();
    for (const wall of walls)
      if (beam === undefined || isAhead({ x, y, beam }, wall)) traceShade(g, { x, y, r }, wall);
    g.fill();
  }
}

/** A headlight from the left edge to the right, as high as its reach, `k` pixels per unit. */
function paintBeam(r: number, color: string, strength: number, k: number): HTMLCanvasElement {
  const { canvas, g } = createSheet(Math.ceil(r * k), Math.ceil(r * k), SMALL);
  g.setTransform(k, 0, 0, k, 0, (r / 2) * k);
  g.fillStyle = glow(g, 0, 0, r, color, strength);
  g.globalAlpha = 0.45;
  for (const half of CONES) {
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, r, -half, half);
    g.closePath();
    g.fill();
  }
  return canvas;
}

/** Boxes side by side in rows no longer than `w`, and how high all of the rows are. */
export function shelve<T extends Pick<Region, "w" | "h">>(
  boxes: readonly T[],
  w: number,
): { placed: (T & { left: number; top: number })[]; height: number } {
  let [left, top, row] = [0, 0, 0];
  const placed = boxes.map((box) => {
    if (left + box.w > w) [left, top, row] = [0, top + row, 0];
    const at = { ...box, left, top };
    left += box.w;
    row = Math.max(row, box.h);
    return at;
  });
  return { placed, height: top + row };
}

/** The pixels that a lamp can light up, on a picture of `w` by `h` with `k` pixels per unit. */
export function boxOf(
  { x, y, r, beam }: Pick<Lamp, "x" | "y" | "r" | "beam">,
  { x0, y0 }: Pick<View, "x0" | "y0">,
  k: number,
  w: number,
  h: number,
): Region {
  let [left, top, right, bottom] = [x - r, y - r, x + r, y + r];
  if (beam !== undefined) {
    const wide = CONES[0];
    // Where the arc of the beam ends, and where it is furthest to a side.
    const angles = [beam - wide, beam + wide];
    for (let a = Math.ceil((beam - wide) / QUARTER) * QUARTER; a < beam + wide; a += QUARTER)
      angles.push(a);
    const [xs, ys] = [
      angles.map((a) => x + Math.cos(a) * r),
      angles.map((a) => y + Math.sin(a) * r),
    ];
    [left, right] = [Math.min(x, ...xs), Math.max(x, ...xs)];
    [top, bottom] = [Math.min(y, ...ys), Math.max(y, ...ys)];
  }
  const pixel = (at: number, from: number, most: number) =>
    Math.max(0, Math.min(most, (at - from) * k));
  const [fromX, fromY] = [Math.floor(pixel(left, x0, w)), Math.floor(pixel(top, y0, h))];
  return {
    ...{ x: fromX, y: fromY },
    w: Math.ceil(pixel(right, x0, w)) - fromX,
    h: Math.ceil(pixel(bottom, y0, h)) - fromY,
  };
}

/** Whether a wall can throw a shadow into a beam: not if all of it is behind the lamp. */
function isAhead(
  { x, y, beam }: { x: number; y: number; beam: number },
  [x1, y1, x2, y2]: Line,
): boolean {
  const [c, s] = [Math.cos(beam), Math.sin(beam)];
  return (x1 - x) * c + (y1 - y) * s > 0 || (x2 - x) * c + (y2 - y) * s > 0;
}

/** Sunlight that falls between leaves or clouds, in long patches that hardly move. */
function paintSunbeams(g: Ctx, view: View, sunbeam: string, beams: number, time: number): void {
  const color = rgb(sunbeam).join();
  for (let i = 0; i < beams; i++) {
    const r = 90 + hash(i, 4) * 120;
    const strength = 0.42 + Math.sin(time * 0.5 + i * 2) * 0.07;
    g.save();
    g.translate(
      view.x0 + ((hash(i, 1) + time * 0.004) % 1) * (view.x1 - view.x0),
      view.y0 + hash(i, 2) * (view.y1 - view.y0),
    );
    g.rotate(0.57);
    g.scale(1.9, 0.62);
    const fade = g.createRadialGradient(0, 0, r * 0.2, 0, 0, r);
    fade.addColorStop(0, `rgba(${color},${strength})`);
    fade.addColorStop(0.55, `rgba(${color},${strength * 0.7})`);
    fade.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = fade;
    g.fillRect(-r, -r, 2 * r, 2 * r);
    g.restore();
  }
}

/** Tanks as lines across the light of a blast; none for one that is in the middle of it. */
function inTheWay({ x, y }: Lamp, living: readonly Pose[]): Line[] {
  return living.flatMap((tank): Line[] => {
    const [dx, dy] = [tank.x - x, tank.y - y];
    const far = Math.hypot(dx, dy);
    if (far < HALF * 2) return [];
    const [sx, sy] = [(-dy / far) * HALF, (dx / far) * HALF];
    return [[tank.x + sx, tank.y + sy, tank.x - sx, tank.y - sy]];
  });
}

/** Add to the path what lies behind a wall, seen from the lamp. */
export function traceShade(
  g: Ctx,
  { x, y, r }: Pick<Lamp, "x" | "y" | "r">,
  [x1, y1, x2, y2]: Line,
): void {
  if (Math.min(x1, x2) > x + r || Math.max(x1, x2) < x - r) return;
  if (Math.min(y1, y2) > y + r || Math.max(y1, y2) < y - r) return;
  const beyond = (px: number, py: number): [number, number] => {
    const far = Math.hypot(px - x, py - y) || 1;
    return [px + ((px - x) / far) * r * 2, py + ((py - y) / far) * r * 2];
  };
  // All the same way round: where two of them overlap, they must not cancel out.
  const clockwise = (x1 - x) * (y2 - y) - (x2 - x) * (y1 - y) > 0;
  const [ax, ay, bx, by] = clockwise ? [x1, y1, x2, y2] : [x2, y2, x1, y1];
  g.moveTo(ax, ay);
  g.lineTo(bx, by);
  g.lineTo(...beyond(bx, by));
  g.lineTo(...beyond((ax + bx) / 2, (ay + by) / 2));
  g.lineTo(...beyond(ax, ay));
  g.closePath();
}
