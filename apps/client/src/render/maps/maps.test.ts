import { ARENA, BRICK_HITS, createMatch, STEEL, type GameConfig, type Maze } from "@tank/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recorder } from "../test-canvas.ts";
import { changedRegion, segmentsOf, wallsNear } from "./bake.ts";
import { MAPS } from "./index.ts";
import { createNoise } from "./noise.ts";
import { paintMap, type Painter } from "./painting.ts";
import { Scene } from "./scene.ts";
import type { MapArt, Segment, View } from "./types.ts";

const wall = (left: number): Segment => ({
  ...{ col: 3, row: 2, flat: true, x: 3 * ARENA.cell, y: 2 * ARENA.cell },
  left,
});
const view: View = {
  ...{ width: ARENA.width, height: ARENA.height, scale: 0.1, w: 100, h: 70 },
  ...{ x0: -60, y0: -70, x1: 940, y1: 630 },
};

beforeEach(() => {
  const createElement = () => ({ width: 0, height: 0, getContext: () => recorder().g });
  vi.stubGlobal("document", { createElement });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe.each(Object.entries<MapArt>(MAPS))("map %s", (_, art) => {
  const drawn = (part: "steel" | "brick", left: number) => {
    const { g, calls } = recorder();
    art[part](g, wall(left));
    return calls.join("\n");
  };

  it("shows apart steel, whole bricks and cracked ones", () => {
    const pictures = [drawn("steel", STEEL), drawn("brick", BRICK_HITS), drawn("brick", 1)];
    expect(new Set(pictures).size).toBe(3);
    for (const picture of pictures) expect(picture).not.toBe("");
  });

  it("paints the same thing every time", () => {
    expect(drawn("steel", STEEL)).toBe(drawn("steel", STEEL));
    const props = () => {
      const { g, calls } = recorder();
      for (const out of [32, 60, 90, 120])
        art.prop({ x: -out, y: 40, out, broad: 0.3, q: 0.4, k: 0.5 }, view)?.paint(g);
      return calls;
    };
    expect(props().length).toBeGreaterThan(0);
    expect(props()).toEqual(props());
  });

  it("has weather that depends on the time alone", () => {
    const { weather } = art;
    const shown = (time: number) => {
      const { g, calls } = recorder();
      weather.ground?.(g, view, time);
      weather.sky(g, view, time);
      return [...calls, JSON.stringify(weather.lights?.(view, time))];
    };
    expect(shown(3).length).toBeGreaterThan(20);
    expect(shown(3)).toEqual(shown(3));
    expect(shown(3)).not.toEqual(shown(3.5));
  });

  it("keeps its colours within what a screen can show", () => {
    for (const fine of [0, 0.5, 1])
      for (const out of [0, 80])
        for (const part of art.ground(
          { x: 1, y: 2, fine, broad: 0.7, out, path: 0.5 },
          createNoise(1),
          view,
        )) {
          expect(part).toBeGreaterThanOrEqual(0);
          expect(part).toBeLessThanOrEqual(255);
        }
  });
});

describe("island", () => {
  it("has foam that is one closed line, in strokes that stay short", () => {
    const { g, calls } = recorder();
    MAPS.island.waves?.(g, view, 1, createNoise(1));
    const strokes: [number, number][][] = [];
    for (const call of calls)
      if (call.startsWith("beginPath")) strokes.push([]);
      else if (call.startsWith("lineTo"))
        strokes.at(-1)?.push(call.slice(7, -1).split(",").map(Number) as [number, number]);
    const lines = [strokes.slice(0, strokes.length / 2), strokes.slice(strokes.length / 2)];
    for (const line of lines)
      for (const [i, stroke] of line.entries()) {
        expect(stroke.at(-1)).toEqual(line[(i + 1) % line.length]?.[0]);
        const [xs, ys] = [stroke.map(([x]) => x), stroke.map(([, y]) => y)];
        expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(view.width / 2);
        expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(view.height / 2);
      }
  });
});

describe("noise", () => {
  it("depends on the seed alone", () => {
    const points = Array.from({ length: 40 }, (_, i) => [i * 0.37 - 5, i * 1.3] as const);
    const sample = (seed: number) => points.map(([x, y]) => createNoise(seed).rough(x, y));
    expect(sample(3)).toEqual(sample(3));
    expect(sample(3)).not.toEqual(sample(4));
    for (const n of sample(3)) expect(n >= 0 && n <= 1).toBe(true);
  });
});

describe("scene", () => {
  const config: GameConfig = {
    rules: "arcade",
    mode: "ffa",
    control: "spin",
    map: "mixed",
    difficulty: "normal",
    items: true,
    bots: 3,
    humans: [],
    ghosts: false,
  };
  const newMaze = (seed: number): Maze => createMatch(config, 3, seed).game.maze;
  /** The maze after a hit at its first brick wall. */
  const hit = (maze: Maze): Maze => {
    const bricks = [...maze.bricks];
    const at = bricks.findIndex((n) => n > 0);
    bricks[at] = (bricks[at] ?? 0) - 1;
    return { ...maze, bricks };
  };
  const setUp = () => {
    const ground = vi.fn<MapArt["ground"]>((spot, ...rest) => MAPS.jungle.ground(spot, ...rest));
    const post = vi.fn<MapArt["post"]>();
    const scene = new Scene({ ...MAPS.jungle, ground, post });
    scene.setView(view);
    /** Which of the two pictures were painted since the last call. */
    const painted = () => {
      const out = { ground: ground.mock.calls.length > 0, walls: post.mock.calls.length > 0 };
      ground.mockClear();
      post.mockClear();
      return out;
    };
    return { scene, painted };
  };

  it("paints the walls again when a brick is hit, and the ground only for another round", () => {
    const { scene, painted } = setUp();
    const maze = newMaze(5);
    scene.update(maze, 1);
    expect(painted()).toEqual({ ground: true, walls: true });
    scene.update(maze, 1);
    expect(painted()).toEqual({ ground: false, walls: false });
    scene.update(hit(maze), 1);
    expect(painted()).toEqual({ ground: false, walls: true });
    scene.reset();
    scene.update(hit(maze), 1);
    expect(painted()).toEqual({ ground: false, walls: false });
    scene.reset();
    scene.update(newMaze(6), 2);
    expect(painted()).toEqual({ ground: true, walls: true });
  });

  it("paints everything again for another size", () => {
    const { scene, painted } = setUp();
    const maze = newMaze(5);
    scene.update(maze, 1);
    painted();
    scene.setView({ ...view, w: 90 });
    scene.update(maze, 1);
    expect(painted()).toEqual({ ground: true, walls: true });
  });

  /** A scene whose pictures are only painted when the test says so. */
  const setUpLater = () => {
    const orders: Parameters<Painter>[] = [];
    const onPainted = vi.fn();
    const scene = new Scene(MAPS.jungle, (...order) => orders.push(order), onPainted);
    scene.setView(view);
    const finish = (at: number) => {
      const [order, done] = orders[at] ?? [];
      if (order) done?.(paintMap(MAPS.jungle, order));
    };
    return { scene, orders, onPainted, finish };
  };

  it("has nothing to show until its pictures are painted, and says when they are", () => {
    const { scene, orders, onPainted, finish } = setUpLater();
    const maze = newMaze(5);
    expect(scene.update(maze, 1)).toBe(false);
    expect(scene.update(maze, 1)).toBe(false);
    expect(orders).toHaveLength(1);
    finish(0);
    expect(onPainted).toHaveBeenCalledOnce();
    expect(scene.update(maze, 1)).toBe(true);
    scene.reset();
    expect(scene.update(newMaze(6), 2)).toBe(false);
  });

  it("ignores pictures of a round that is over by the time they are painted", () => {
    const { scene, onPainted, finish } = setUpLater();
    scene.update(newMaze(5), 1);
    scene.reset();
    scene.update(newMaze(6), 2);
    finish(0);
    expect(onPainted).not.toHaveBeenCalled();
    expect(scene.update(newMaze(6), 2)).toBe(false);
    finish(1);
    expect(scene.update(newMaze(6), 2)).toBe(true);
  });

  it("goes on with the old pictures in another size, but not when the arena is turned", () => {
    const { scene, orders, finish } = setUpLater();
    const maze = newMaze(5);
    scene.update(maze, 1);
    finish(0);
    scene.setView({ ...view, w: 90 });
    expect(scene.update(maze, 1)).toBe(true);
    expect(scene.wallPicture?.width).toBe(90);
    expect(orders).toHaveLength(2);
    scene.setView({ ...view, width: view.height, height: view.width });
    expect(scene.update(maze, 1)).toBe(false);
    expect(orders).toHaveLength(3);
  });

  it("shows the hits that bricks took while it was being painted", () => {
    const { scene, painted } = setUp();
    const { art } = scene;
    let finish: (() => void) | undefined;
    const later = new Scene(art, (order, done) => {
      finish = () => {
        const painting = paintMap(art, order);
        painted();
        done(painting);
      };
    });
    later.setView(view);
    const maze = newMaze(5);
    later.update(maze, 1);
    expect(later.update(hit(maze), 1)).toBe(false);
    finish?.();
    expect(painted()).toEqual({ ground: false, walls: true });
  });

  it("repaints as far as a lamp shines at night, as it may go out", () => {
    const maze = newMaze(5);
    const [before, after] = [segmentsOf(maze), segmentsOf(hit(maze))];
    const day = changedRegion(view, before, after);
    const night = changedRegion(view, before, after, true);
    expect(night?.w).toBeGreaterThan(day?.w ?? Infinity);
    const lamps = Array.from({ length: 50 }, (_, i) => MAPS.lantern.night?.lamp(0, 0, i / 50));
    expect(lamps.some((lamp) => lamp)).toBe(true);
    expect(Math.max(...lamps.map((lamp) => lamp?.r ?? 0))).toBeLessThan(120);
  });

  it("paints only the walls that show in a region: all for the whole picture, more at night", () => {
    const maze = newMaze(5);
    const [before, after] = [segmentsOf(maze), segmentsOf(hit(maze))];
    const region = changedRegion(view, before, after) ?? { x: 0, y: 0, w: 0, h: 0 };
    const near = wallsNear(view, after, region);
    const changed = after.find((s, i) => s.left !== before[i]?.left);
    expect(near).toContain(changed);
    expect(near.length).toBeLessThan(after.length / 2);
    expect(wallsNear(view, after, region, true).length).toBeGreaterThan(near.length);
    expect(wallsNear(view, after, { x: 0, y: 0, w: view.w, h: view.h })).toEqual(after);
  });

  it("limits the repainting to what is around the wall that was hit", () => {
    const maze = newMaze(5);
    const [before, after] = [segmentsOf(maze), segmentsOf(hit(maze))];
    expect(changedRegion(view, before, before)).toBeNull();
    const region = changedRegion(view, before, after);
    expect(region?.w).toBeGreaterThan(0);
    expect((region?.w ?? 0) * (region?.h ?? 0)).toBeLessThan((view.w * view.h) / 4);
  });
});
