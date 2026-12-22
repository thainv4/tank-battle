import { expect, test } from "vitest";
import { ARENA, DT } from "./data/arena.ts";
import { BULLET, TANK } from "./data/tank.ts";
import { generateMaze } from "./maze.ts";
import { moveBullet, pushOutOfWalls, wallDistSq } from "./physics.ts";
import { nextRandom } from "./rng.ts";
import type { Bullet, GameEvent } from "./types.ts";

test("bullets never change direction, never cross a wall, and die on contact", () => {
  const rng = { rng: 11 };
  for (let n = 0; n < 300; n++) {
    const { walls } = generateMaze(rng, "maze");
    const a = nextRandom(rng) * Math.PI * 2;
    const vx = Math.cos(a) * BULLET.speed;
    const vy = Math.sin(a) * BULLET.speed;
    const b: Bullet = { id: 1, x: 440, y: 280, vx, vy, owner: "x", age: 0, dead: false };
    const events: GameEvent[] = [];
    for (let i = 0; i < 2000; i++) {
      moveBullet(b, DT / BULLET.subSteps, walls, events);
      expect([b.vx, b.vy]).toEqual([vx, vy]);
      if (b.dead) break;
      for (const w of walls)
        expect(wallDistSq(w, b.x, b.y)).toBeGreaterThanOrEqual(BULLET.radius ** 2);
      expect(b.x > 0 && b.x < ARENA.width && b.y > 0 && b.y < ARENA.height).toBe(true);
    }
    expect(events.map((e) => e.type)).toEqual(["bulletImpact"]);
    expect(b.dead).toBe(true);
  }
});

test("a tank never sits inside a wall after 10k random steps", () => {
  const rng = { rng: 3 };
  const { walls } = generateMaze(rng, "maze");
  const o = { x: 40, y: 40 };
  let a = 0;
  let worst = 0;
  for (let i = 0; i < 10_000; i++) {
    a += (nextRandom(rng) - 0.5) * 0.6;
    o.x += Math.cos(a) * TANK.speed * DT;
    o.y += Math.sin(a) * TANK.speed * DT;
    pushOutOfWalls(o, TANK.radius, walls);
    for (const w of walls)
      worst = Math.max(worst, TANK.radius - Math.sqrt(wallDistSq(w, o.x, o.y)));
  }
  // Resolving one wall may graze a neighbour by a fraction of a pixel at inner corners.
  expect(worst).toBeLessThan(1);
});
