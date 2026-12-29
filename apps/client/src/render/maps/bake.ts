import { ARENA, edgeOf, nextRandom, STEEL, type Maze } from "@tank/core";
import { SCENERY } from "../../theme.ts";
import type { Ctx } from "../shapes.ts";
import { broadAt, createNoise, hash, smooth, type Noise } from "./noise.ts";
import { isCracked } from "./solids.ts";
import { ramp, rgb, SUN } from "./tones.ts";
import type { Light, MapArt, Place, Prop, Segment, View } from "./types.ts";

const { cell } = ARENA;
/** World units per pixel of the ground, at least: finer than this does not show. */
const GRAIN = 1.4;
/** Length of the shadow of a wall, and the steps in which it is drawn. */
const SHADOW = { tall: 18, steps: 12 };
/** Half the depth of a wall on the ground, as far as its shadow is concerned. */
const HALF = 8;
const DETAILS = 150;
const PROPS = { tries: 900, most: 240 };

export interface Sheet {
  canvas: HTMLCanvasElement;
  g: Ctx;
}

/** Workers have canvases of another kind, which can do all that is needed here. */
const newCanvas = (): HTMLCanvasElement =>
  typeof document === "undefined"
    ? (new OffscreenCanvas(1, 1) as unknown as HTMLCanvasElement)
    : document.createElement("canvas");

export function createSheet(
  w: number,
  h: number,
  // A worker paints by itself: on the GPU it would still hold up the page.
  options: CanvasRenderingContext2DSettings = {
    willReadFrequently: typeof document === "undefined",
  },
): Sheet {
  const canvas = newCanvas();
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const g = canvas.getContext("2d", options);
  if (!g) throw new Error("Canvas 2D is not available");
  return { canvas, g };
}

/** Draw in world units. */
export function aim(g: Ctx, { scale, x0, y0 }: View): void {
  g.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale);
}

/** The walls as they are seen; `standing`: with the arena turned, as in facing.ts. */
export function segmentsOf(maze: Maze, standing = false): Segment[] {
  const cols = ARENA.width / cell;
  return maze.walls.map((w) => {
    const col = Math.round((w.x + ARENA.wall / 2) / cell);
    const row = Math.round((w.y + ARENA.wall / 2) / cell);
    const left = maze.bricks[edgeOf(w)] ?? STEEL;
    const flat = w.w > w.h;
    const seen = standing
      ? { col: row, row: cols - col - Number(flat), flat: !flat }
      : { col, row, flat };
    return { ...seen, x: seen.col * cell, y: seen.row * cell, left };
  });
}

/** The corners of the grid that a wall touches. */
function postsOf(walls: readonly Segment[]): { x: number; y: number; q: number }[] {
  const posts = new Map<string, { x: number; y: number; q: number }>();
  for (const { col, row, flat } of walls)
    for (const [c, r] of [[col, row], flat ? [col + 1, row] : [col, row + 1]] as const)
      posts.set(`${c},${r}`, { x: c * cell, y: r * cell, q: hash(c, r, 8) });
  return [...posts.values()];
}

/** How far a point is from the arena. */
const outside = ({ width, height }: View, x: number, y: number) =>
  Math.hypot(Math.max(-x, 0, x - width), Math.max(-y, 0, y - height));

/** How worn a point of the arena is: most along the lines that lead from cell to cell. */
function pathsOf(view: View, walls: readonly Segment[], noise: Noise) {
  const closed = new Set(walls.map(({ flat, col, row }) => `${flat ? "h" : "v"}${col},${row}`));
  const cols = view.width / cell;
  const rows = view.height / cell;
  const cells = Array.from({ length: cols * rows }, (_, i) => {
    const [c, r] = [i % cols, Math.floor(i / cols)];
    return {
      up: !closed.has(`h${c},${r}`),
      right: !closed.has(`v${c + 1},${r}`),
      down: !closed.has(`h${c},${r + 1}`),
      left: !closed.has(`v${c},${r}`),
    };
  });
  return (x: number, y: number, fine: number) => {
    const c = Math.min(cols - 1, Math.floor(x / cell));
    const r = Math.min(rows - 1, Math.floor(y / cell));
    const open = cells[r * cols + c];
    if (!open) return 0;
    const [dx, dy] = [x - (c + 0.5) * cell, y - (r + 0.5) * cell];
    let far = Math.hypot(dx, dy);
    if (dy < 0 ? open.up : open.down) far = Math.min(far, Math.abs(dx));
    if (dx < 0 ? open.left : open.right) far = Math.min(far, Math.abs(dy));
    const worn = smooth(0.3, 0.52, noise.soft(x / 74 + 5, y / 74 + 9) + 0.12);
    return (1 - smooth(3, 24, far + (fine - 0.5) * 62)) * worn;
  };
}

/** The bare ground, one pixel at a time. */
function paintTerrain(g: Ctx, art: MapArt, view: View, walls: readonly Segment[], noise: Noise) {
  const step = Math.max(GRAIN, 1 / view.scale);
  const w = Math.ceil((view.x1 - view.x0) / step) + 1;
  const h = Math.ceil((view.y1 - view.y0) / step) + 1;
  const sheet = createSheet(w, h);
  const image = sheet.g.createImageData(w, h);
  const heights = new Float32Array(w * h);
  const pathAt = pathsOf(view, walls, noise);
  for (let row = 0, i = 0; row < h; row++)
    for (let col = 0; col < w; col++, i++) {
      const [x, y] = [view.x0 + col * step, view.y0 + row * step];
      const fine = (heights[i] = noise.rough(x / 58 + 70, y / 58 + 70));
      const out = outside(view, x, y);
      const path = out ? 0 : pathAt(x, y, fine);
      const color = art.ground({ x, y, fine, broad: broadAt(noise, x, y), out, path }, noise, view);
      // Slopes that face the light are brighter.
      const before = row && col ? (heights[i - w - 1] ?? fine) : fine;
      const light = 1 + (fine - before) * 2.6;
      image.data[i * 4] = color[0] * light;
      image.data[i * 4 + 1] = color[1] * light;
      image.data[i * 4 + 2] = color[2] * light;
      image.data[i * 4 + 3] = 255;
    }
  sheet.g.putImageData(image, 0, 0);
  g.imageSmoothingQuality = "high";
  g.drawImage(sheet.canvas, view.x0, view.y0, w * step, h * step);
}

/** Things around the arena, none too close to another, the nearest to the viewer last. */
function propsOf(art: MapArt, view: View, seed: number, noise: Noise): Prop[] {
  const rng = { rng: seed };
  const { gap, near } = art.spacing;
  const places: Place[] = [];
  for (let i = 0; i < PROPS.tries && places.length < PROPS.most; i++) {
    const x = view.x0 - 20 + nextRandom(rng) * (view.x1 - view.x0 + 40);
    const y = view.y0 - 10 + nextRandom(rng) * (view.y1 - view.y0 + 70);
    const out = outside(view, x, y);
    if (out < near || places.some((p) => Math.hypot(p.x - x, p.y - y) < gap)) continue;
    const broad = broadAt(noise, x, y);
    places.push({ x, y, out, broad, q: nextRandom(rng), k: nextRandom(rng) });
  }
  return places
    .map((place) => art.prop(place, view))
    .filter((prop) => prop !== null)
    .sort((a, b) => a.y - b.y);
}

/** All that stays as it is for the whole round. The same `seed` paints the same picture. */
export function bakeGround(
  art: MapArt,
  view: View,
  walls: readonly Segment[],
  seed: number,
  noise: Noise,
): { canvas: HTMLCanvasElement; lights: Light[] } {
  const { canvas, g } = createSheet(view.w, view.h);
  aim(g, view);
  g.lineCap = g.lineJoin = "round";
  paintTerrain(g, art, view, walls, noise);
  art.floor?.(g, view);
  const rng = { rng: seed };
  for (let i = 0; i < DETAILS; i++) {
    const [x, y] = [nextRandom(rng) * view.width, nextRandom(rng) * view.height];
    const [q, k] = [nextRandom(rng), nextRandom(rng)];
    const fromLine = (at: number) => Math.abs(((at + cell / 2) % cell) - cell / 2);
    if (fromLine(x) > 14 && fromLine(y) > 14) art.detail(g, x, y, q, k);
  }
  const props = propsOf(art, view, seed, noise);
  g.fillStyle = art.colors.shade;
  for (const { x, y, shadow, wide = shadow } of props) {
    if (!shadow) continue;
    g.beginPath();
    g.ellipse(x + shadow * 0.68, y + shadow * 0.1, wide * 1.25, shadow * 0.62, 0.25, 0, 7);
    g.fill();
  }
  for (const prop of props) prop.paint(g);
  return { canvas, lights: props.flatMap(({ light }) => light ?? []) };
}

/** A part of the canvas, in whole pixels. */
export interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Room around a wall that its posts, shadow and shade can take, in world units. */
const REACH = 44;
/** The same at night, when a lamp may go out with its post. */
const NIGHT_REACH = 120;

/** Where the picture changes from one set of walls to the next; null: nowhere. */
export function changedRegion(
  view: View,
  before: readonly Segment[],
  after: readonly Segment[],
  night = false,
): Region | null {
  const keyOf = ({ col, row, flat, left }: Segment) => `${col},${row},${flat},${left}`;
  const [old, now] = [new Set(before.map(keyOf)), new Set(after.map(keyOf))];
  const changed = [
    ...before.filter((s) => !now.has(keyOf(s))),
    ...after.filter((s) => !old.has(keyOf(s))),
  ];
  if (!changed.length) return null;
  const reach = night ? NIGHT_REACH : REACH;
  const pixel = (at: number, from: number, most: number) =>
    Math.max(0, Math.min(most, Math.round((at - from) * view.scale)));
  const left = Math.min(...changed.map((s) => s.x)) - reach;
  const top = Math.min(...changed.map((s) => s.y)) - reach;
  const right = Math.max(...changed.map((s) => (s.flat ? s.x + cell : s.x))) + reach;
  const bottom = Math.max(...changed.map((s) => (s.flat ? s.y : s.y + cell))) + reach;
  const x = pixel(left, view.x0, view.w);
  const y = pixel(top, view.y0, view.h);
  return { x, y, w: pixel(right, view.x0, view.w) - x, h: pixel(bottom, view.y0, view.h) - y };
}

/** The walls that show in a region of the picture, themselves or by their shadows and lamps. */
export function wallsNear(
  view: View,
  walls: readonly Segment[],
  { x, y, w, h }: Region,
  night = false,
): Segment[] {
  const reach = night ? NIGHT_REACH : REACH;
  const [left, top] = [view.x0 + x / view.scale - reach, view.y0 + y / view.scale - reach];
  const [right, bottom] = [left + w / view.scale + 2 * reach, top + h / view.scale + 2 * reach];
  return walls.filter(
    (wall) =>
      wall.x <= right &&
      wall.y <= bottom &&
      wall.x + (wall.flat ? cell : 0) >= left &&
      wall.y + (wall.flat ? 0 : cell) >= top,
  );
}

/** Trace where the walls stand; a cracked one has a hole in the middle. */
function traceWalls(g: Ctx, walls: readonly Segment[]): void {
  for (const wall of walls)
    for (const [from, length] of wall.left > 0 && isCracked(wall)
      ? ([
          [6, 24],
          [50, 24],
        ] as const)
      : ([[0, cell]] as const))
      if (wall.flat) g.rect(wall.x + from, wall.y - HALF, length, HALF * 2);
      else g.rect(wall.x - HALF, wall.y + from, HALF * 2, length);
}

/**
 * Paint the walls and, on a copy of the ground, their shadows. With a `region`, the rest of both
 * pictures stays as it is.
 */
export function bakeWalls(
  art: MapArt,
  view: View,
  all: readonly Segment[],
  ground: { canvas: CanvasImageSource; lights: readonly Light[] },
  { floor, solids }: { floor: Ctx; solids: Ctx },
  region: Region = { x: 0, y: 0, w: view.w, h: view.h },
): void {
  if (!region.w || !region.h) return;
  const { x: left, y: top, w, h } = region;
  // Every wall is made of hundreds of strokes: the others would only be clipped away.
  const walls = wallsNear(view, all, region, !!art.night);
  const posts = postsOf(walls);
  const shadow = createSheet(w, h);
  const s = shadow.g;
  const aimShadow = () => {
    aim(s, { ...view, x0: view.x0 + left / view.scale, y0: view.y0 + top / view.scale });
  };
  for (const g of [floor, solids]) {
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.beginPath();
    g.rect(left, top, w, h);
    g.clip();
  }
  floor.drawImage(ground.canvas, left, top, w, h, left, top, w, h);

  // Shade close to the walls.
  aimShadow();
  s.fillStyle = s.shadowColor = "black";
  s.shadowBlur = 9 * view.scale;
  s.beginPath();
  traceWalls(s, walls);
  s.fill();
  s.shadowBlur = 0;
  floor.globalAlpha = 0.3;
  floor.drawImage(shadow.canvas, left, top);
  floor.globalAlpha = 1;

  // The shadow they throw: their outline, moved along step by step.
  s.setTransform(1, 0, 0, 1, 0, 0);
  s.clearRect(0, 0, w, h);
  aimShadow();
  const stride = SHADOW.tall / SHADOW.steps;
  for (let i = 0; i <= SHADOW.steps; i++) {
    s.save();
    s.translate(i * stride * SUN.x, i * stride * SUN.y);
    s.beginPath();
    traceWalls(s, walls);
    for (const { x, y } of posts) s.rect(x - 9, y - 9, 18, 18);
    s.fill();
    s.restore();
  }
  s.setTransform(1, 0, 0, 1, 0, 0);
  s.globalCompositeOperation = "source-in";
  s.fillStyle = art.colors.shade;
  s.fillRect(0, 0, w, h);
  floor.drawImage(shadow.canvas, left, top);

  const [cx, cy] = [view.w / 2, view.h / 2];
  const corners = floor.createRadialGradient(
    ...([cx, cy, Math.min(view.w, view.h) * 0.45] as const),
    ...([cx, cy, Math.hypot(view.w, view.h) * 0.56] as const),
  );
  corners.addColorStop(0, "transparent");
  corners.addColorStop(1, SCENERY.vignette);
  floor.fillStyle = corners;
  floor.fillRect(left, top, w, h);

  solids.clearRect(left, top, w, h);
  aim(solids, view);
  solids.lineCap = solids.lineJoin = "round";
  // From the back to the front; posts cover the ends of the walls.
  const parts = [
    ...walls.map((wall) => ({
      y: wall.flat ? wall.y : wall.y + cell - 9,
      paint: () => {
        art[wall.left === STEEL ? "steel" : "brick"](solids, wall);
      },
    })),
    ...posts.map(({ x, y, q }) => ({
      y: y + 1,
      paint: () => {
        art.post(solids, x, y, q);
      },
    })),
  ].sort((a, b) => a.y - b.y);
  for (const part of parts) part.paint();
  if (art.night) {
    const { lamp } = art.night;
    const lights = [...ground.lights, ...posts.flatMap(({ x, y, q }) => lamp(x, y, q) ?? [])];
    darken({ floor, solids }, view, region, art.night.dark, lights);
  }
  for (const g of [floor, solids]) g.restore();
}

/** Take the light away from both pictures, except around the lamps. */
function darken(
  { floor, solids }: { floor: Ctx; solids: Ctx },
  view: View,
  { x: left, y: top, w, h }: Region,
  dark: string,
  lights: readonly Light[],
): void {
  // Half the size will do: there is nothing sharp in it.
  const { canvas, g } = createSheet(w / 2, h / 2);
  g.fillStyle = dark;
  g.fillRect(0, 0, canvas.width, canvas.height);
  const scale = view.scale / 2;
  aim(g, { ...view, scale, x0: view.x0 + left / view.scale, y0: view.y0 + top / view.scale });
  g.globalCompositeOperation = "lighter";
  for (const { x, y, r, color } of lights) {
    g.fillStyle = glow(g, x, y, r, color, 0.8);
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // On the walls, only where there is a wall, and a little less than on the ground.
  const mask = createSheet(w, h);
  mask.g.drawImage(canvas, 0, 0, w, h);
  mask.g.globalCompositeOperation = "destination-in";
  mask.g.drawImage(solids.canvas, left, top, w, h, 0, 0, w, h);
  for (const [target, picture, alpha] of [
    [floor, canvas, 1],
    [solids, mask.canvas, 0.7],
  ] as const) {
    target.save();
    target.setTransform(1, 0, 0, 1, 0, 0);
    target.globalAlpha = alpha;
    target.globalCompositeOperation = "multiply";
    target.drawImage(picture, left, top, w, h);
    target.restore();
  }
}

/** Light that fades out towards `r`; `strength` in the middle. */
export function glow(
  g: Ctx,
  x: number,
  y: number,
  r: number,
  color: string,
  strength: number,
): CanvasGradient {
  const fade = g.createRadialGradient(x, y, 0, x, y, r);
  const at = (alpha: number) => `rgba(${rgb(color).join()},${alpha})`;
  fade.addColorStop(0, at(strength));
  fade.addColorStop(0.45, at(strength * 0.38));
  fade.addColorStop(1, at(0));
  return fade;
}

const TILE = 220;

/** A tile of water, mirrored so that it repeats without a seam. */
export function bakeWater(art: MapArt): HTMLCanvasElement {
  const small = createSheet(TILE, TILE);
  const image = small.g.createImageData(TILE, TILE);
  const noise = createNoise(0);
  const [deep, light] = art.colors.water;
  const color = ramp([deep, light]);
  for (let i = 0; i < TILE * TILE; i++) {
    const at = noise.rough((i % TILE) / 26, Math.floor(i / TILE) / 26);
    image.data.set([...color(at * 1.7 - 0.35), 255], i * 4);
  }
  small.g.putImageData(image, 0, 0);
  const { canvas, g } = createSheet(TILE * 2, TILE * 2);
  for (const x of [1, -1])
    for (const y of [1, -1]) {
      g.setTransform(x, 0, 0, y, x < 0 ? TILE * 2 : 0, y < 0 ? TILE * 2 : 0);
      g.drawImage(small.canvas, 0, 0);
    }
  return canvas;
}
