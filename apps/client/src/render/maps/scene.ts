import { ARENA, type Maze } from "@tank/core";
import { SCENERY } from "../../theme.ts";
import type { Ctx } from "../shapes.ts";
import {
  bakeGround,
  bakeWalls,
  bakeWater,
  changedRegion,
  createSheet,
  glow,
  segmentsOf,
} from "./bake.ts";
import { createNoise } from "./noise.ts";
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
  private view: View | null = null;
  /** Whether anything but a hit on a brick may have changed. */
  private stale = true;
  /** As they are seen, see facing.ts. */
  walls: readonly Segment[] = [];
  /** What the ground was painted with. */
  private seed = NaN;
  /** Hits left of all bricks when the walls were painted; every shot at one lowers it. */
  private hits = 0;
  private ground: ReturnType<typeof bakeGround> | null = null;
  private noise = createNoise(0);
  private readonly floor = createSheet(1, 1);
  private readonly solids = createSheet(1, 1);
  private water: HTMLCanvasElement | null = null;
  private cloud: HTMLCanvasElement | null = null;
  private beam: HTMLCanvasElement | null = null;

  constructor(art: MapArt) {
    this.art = art;
  }

  setView(view: View): void {
    this.view = view;
    this.ground = null;
    this.stale = true;
  }

  /** Maybe another round: the next `update` looks closer. */
  reset(): void {
    this.stale = true;
  }

  /** Bring the pictures up to date, and paint only what has changed. */
  update(maze: Maze, seed: number): void {
    const { view, art } = this;
    if (!view) return;
    const hits = hitsLeft(maze);
    if (!this.stale && hits === this.hits) return;
    this.hits = hits;
    const before = this.walls;
    this.walls = segmentsOf(maze, view.height > view.width);
    const layers = { floor: this.floor.g, solids: this.solids.g };
    // Walls only ever go: the same round, unless there is one that was not there before.
    const known = new Set(before.map(placeOf));
    const same = seed === this.seed && this.walls.every((wall) => known.has(placeOf(wall)));
    if (!this.ground || (this.stale && !same)) {
      this.stale = false;
      this.seed = seed;
      for (const { canvas } of [this.floor, this.solids]) {
        canvas.width = view.w;
        canvas.height = view.h;
      }
      this.noise = createNoise(seed);
      this.ground = bakeGround(art, view, this.walls, seed, this.noise);
      bakeWalls(art, view, this.walls, this.ground, layers);
      return;
    }
    this.stale = false;
    const region = changedRegion(view, before, this.walls, !!art.night);
    if (region) bakeWalls(art, view, this.walls, this.ground, layers, region);
  }

  drawFloor(g: Ctx): void {
    this.show(g, this.floor.canvas);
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
    this.show(g, this.solids.canvas);
  }

  /** All walls, on a canvas as large as that of the game. */
  get wallPicture(): HTMLCanvasElement {
    return this.solids.canvas;
  }

  private show(g: Ctx, picture: HTMLCanvasElement): void {
    const { view } = this;
    if (view) g.drawImage(picture, view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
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

function paintGlow(color: string): HTMLCanvasElement {
  const r = 96;
  const { canvas, g } = createSheet(r * 2, r * 2);
  g.fillStyle = glow(g, r, r, r, color, 1);
  g.fillRect(0, 0, r * 2, r * 2);
  return canvas;
}
