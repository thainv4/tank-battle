import { ARENA, type Maze } from "@tank/core";
import { SCENERY } from "../../theme.ts";
import type { Ctx } from "../shapes.ts";
import {
  aim,
  bakeWalls,
  bakeWater,
  changedRegion,
  createSheet,
  glow,
  segmentsOf,
  type Sheet,
} from "./bake.ts";
import { createNoise } from "./noise.ts";
import { paintMap, type Painter, type Painting } from "./painting.ts";
import type { MapArt, Segment, View } from "./types.ts";

/** What of a wall can stand in front of a tank, around its corner or upper end. */
const FRONT = { side: 14, above: 34, below: 8 };
/** Half the side of the square that a tank fills. */
const TANK = 36;
/** How far the walls around the arena reach over its edge; more at the top, where they stand up. */
const RIM = { side: 15, top: 40 };
const CLOUDS = [
  { x: 0.1, y: 0.05 },
  { x: 0.55, y: 0.5 },
  { x: 0.85, y: 0.2 },
] as const;
const CLOUD = { w: 420, h: 260, alpha: 0.13, speed: 0.012 };

const placeOf = ({ col, row, flat }: Segment) => `${col},${row},${+flat}`;
const hitsLeft = (maze: Maze) => maze.bricks.reduce((sum, n) => sum + Math.max(0, n), 0);

/** The map on the canvas: pictures painted once and shown until something about them changes. */
export class Scene {
  readonly art: MapArt;
  private readonly paint: Painter;
  private readonly onPainted: () => void;
  private view: View | null = null;
  /** Whether anything but a hit on a brick may have changed. */
  private stale = true;
  /** As they are seen, see facing.ts. */
  walls: readonly Segment[] = [];
  /** What the ground is painted with. */
  private seed = NaN;
  /** Hits left of all bricks when the walls were painted; every shot at one lowers it. */
  private hits = 0;
  /** The pictures of this round; null until they are painted. */
  private painting: Painting | null = null;
  /** Counts the orders: only the latest matters. */
  private orders = 0;
  private noise = createNoise(0);
  private water: HTMLCanvasElement | null = null;
  private cloud: HTMLCanvasElement | null = null;
  private beam: HTMLCanvasElement | null = null;

  /** `onPainted`: pictures that `paint` had to be asked for are there. */
  constructor(
    art: MapArt,
    paint: Painter = (order, done) => {
      done(paintMap(art, order));
    },
    onPainted: () => void = () => undefined,
  ) {
    this.art = art;
    this.paint = paint;
    this.onPainted = onPainted;
  }

  /** Until there are pictures of the new size, those of the old one take their place. */
  setView(view: View): void {
    const { view: before, painting } = this;
    this.view = view;
    this.stale = true;
    if (before?.width !== view.width || !this.walls.length) {
      this.painting = null;
      this.walls = [];
      return;
    }
    if (painting) this.painting = moved(painting, before, view);
    this.order(view);
  }

  /** Maybe another round: the next `update` looks closer. */
  reset(): void {
    this.stale = true;
  }

  /**
   * Bring the pictures up to date, and paint only what has changed. False: there are none of this
   * round yet, and nothing can be drawn.
   */
  update(maze: Maze, seed: number): boolean {
    const { view } = this;
    if (!view) return false;
    const hits = hitsLeft(maze);
    if (!this.stale && hits === this.hits) return this.painting !== null;
    this.stale = false;
    this.hits = hits;
    const before = this.walls;
    this.walls = segmentsOf(maze, view.height > view.width);
    // Walls only ever go: the same round, unless there is one that was not there before.
    const known = new Set(before.map(placeOf));
    const same = seed === this.seed && this.walls.every((wall) => known.has(placeOf(wall)));
    if (same) this.repaint(view, before);
    else {
      this.seed = seed;
      this.painting = null;
      this.order(view);
    }
    return this.isPainted();
  }

  /** Asks again: TypeScript cannot see that `order` may already have been carried out. */
  private isPainted(): boolean {
    return this.painting !== null;
  }

  private order(view: View): void {
    const { walls, seed } = this;
    const order = ++this.orders;
    this.paint({ view, walls, seed }, (painting) => {
      if (order !== this.orders) return;
      this.painting = painting;
      this.noise = createNoise(seed);
      this.repaint(view, walls); // what was hit in the meantime
      this.onPainted();
    });
  }

  /** Walls have been hit since they looked like `before`. */
  private repaint(view: View, before: readonly Segment[]): void {
    const { art, painting, walls } = this;
    const region = painting && changedRegion(view, before, walls, !!art.night);
    if (!region) return;
    const layers = { floor: painting.floor.g, solids: painting.solids.g };
    bakeWalls(art, view, walls, painting.ground, layers, region);
  }

  drawFloor(g: Ctx): void {
    this.show(g, this.painting?.floor.canvas);
  }

  /** What moves on the ground. */
  drawWaves(g: Ctx, time: number): void {
    if (this.view) this.art.waves?.(g, this.view, time, this.noise);
  }

  /** At night, a tank lights up what is in front of it. */
  drawHeadlight(g: Ctx, { x, y, a }: { x: number; y: number; a: number }): void {
    const { night } = this.art;
    if (!night) return;
    this.beam ??= paintGlow(night.firefly);
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.globalAlpha = 0.34;
    g.globalCompositeOperation = "lighter";
    g.drawImage(this.beam, 4, -34, 118, 68);
    g.restore();
  }

  drawWalls(g: Ctx): void {
    this.show(g, this.wallPicture);
  }

  /** All walls, on a canvas as large as that of the game. */
  get wallPicture(): HTMLCanvasElement | undefined {
    return this.painting?.solids.canvas;
  }

  private show(g: Ctx, picture: HTMLCanvasElement | undefined): void {
    const { view } = this;
    if (view && picture)
      g.drawImage(picture, view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
  }

  /** Walls in front of a tank show again on top of it, half transparent, as `draw` paints them. */
  drawCover(
    g: Ctx,
    { x, y }: { x: number; y: number },
    draw = () => {
      this.drawWalls(g);
    },
  ): void {
    const parts: [x: number, y: number, w: number, h: number][] = [];
    for (const wall of this.walls) {
      // The tank is in front of this one.
      if (y > (wall.flat ? wall.y : wall.y + ARENA.cell - 4)) continue;
      const left = Math.max(wall.x - FRONT.side, x - TANK);
      const right = Math.min(wall.x + (wall.flat ? ARENA.cell : 0) + FRONT.side, x + TANK);
      const top = Math.max(wall.y - FRONT.above, y - TANK);
      const bottom = Math.min(wall.y + (wall.flat ? 0 : ARENA.cell) + FRONT.below, y + TANK);
      if (right > left && bottom > top) parts.push([left, top, right - left, bottom - top]);
    }
    if (!parts.length) return;
    g.save();
    g.beginPath();
    for (const part of parts) g.rect(...part);
    g.clip();
    g.globalAlpha = 0.5;
    draw();
    g.restore();
  }

  /** Water where the outer `rings` rings of the arena are gone. */
  drawWater(g: Ctx, rings: number, time: number): void {
    const { view, art } = this;
    if (!view) return;
    this.water ??= bakeWater(art);
    const { width, height } = view;
    const edge = rings * ARENA.cell;
    const size = this.water.width;
    const [left, top] = [-RIM.side, -RIM.top];
    g.save();
    g.beginPath();
    g.roundRect(left, top, width + 2 * RIM.side, height + RIM.top + RIM.side, 16);
    g.rect(edge, edge, width - 2 * edge, height - 2 * edge);
    g.clip("evenodd");
    for (let x = left - size + ((time * 5) % size); x < width + RIM.side; x += size)
      for (let y = top; y < height + RIM.side; y += size)
        g.drawImage(this.water, x, y, size + 0.6, size + 0.6);
    g.restore();
    // Ripples along the new edge.
    g.strokeStyle = art.colors.water[2];
    for (const [out, alpha] of [
      [0, 1],
      [9, 0.45],
      [20, 0.2],
    ] as const) {
      const at = edge - out + Math.sin(time * 2 + out) * 2;
      g.globalAlpha = alpha;
      g.lineWidth = out ? 2 : 5;
      g.beginPath();
      g.roundRect(at, at, width - 2 * at, height - 2 * at, 8);
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  /** Shadows of clouds, and whatever else drifts over this map. */
  drawAir(g: Ctx, time: number): void {
    const { view, art } = this;
    if (!view) return;
    if (!art.night) this.drawClouds(g, view, time);
    art.air?.(g, view, time);
  }

  private drawClouds(g: Ctx, view: View, time: number): void {
    this.cloud ??= paintGlow(SCENERY.cloud);
    const width = view.x1 - view.x0;
    g.globalAlpha = CLOUD.alpha;
    for (const { x, y } of CLOUDS) {
      const at = ((x + time * CLOUD.speed) % 1) * (width + CLOUD.w) - CLOUD.w;
      const down = y * (view.y1 - view.y0);
      g.drawImage(this.cloud, view.x0 + at, view.y0 + down, CLOUD.w, CLOUD.h);
    }
    g.globalAlpha = 1;
  }

  /** Add all that can be seen to the current path. */
  trace(g: Ctx): void {
    const { view } = this;
    if (view) g.rect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
  }
}

/** The same pictures in another view, blurred where they have to be larger. */
function moved({ floor, solids, ground }: Painting, from: View, to: View): Painting {
  const move = (picture: HTMLCanvasElement | ImageBitmap, fill: boolean): Sheet => {
    const sheet = createSheet(to.w, to.h);
    const { g } = sheet;
    // Something similar for the edges, where there may be more to see than before.
    if (fill) g.drawImage(picture, 0, 0, to.w, to.h);
    aim(g, to);
    g.drawImage(picture, from.x0, from.y0, from.x1 - from.x0, from.y1 - from.y0);
    return sheet;
  };
  return {
    floor: move(floor.canvas, true),
    solids: move(solids.canvas, false),
    ground: { canvas: move(ground.canvas, true).canvas, lights: ground.lights },
  };
}

function paintGlow(color: string): HTMLCanvasElement {
  const r = 96;
  const { canvas, g } = createSheet(r * 2, r * 2);
  g.fillStyle = glow(g, r, r, r, color, 1);
  g.fillRect(0, 0, r * 2, r * 2);
  return canvas;
}
