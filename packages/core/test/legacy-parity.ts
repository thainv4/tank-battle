/**
 * Runs the rules of docs/legacy/prototype.html (the source of truth) next to the core, with the
 * same seed and the same key presses, and demands bit-identical results on every step.
 */
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { expect } from "vitest";
import {
  createGame,
  nextRandom,
  step,
  withBots,
  type ControlMode,
  type Difficulty,
  type GameState,
  type MapStyle,
  type TankInput,
} from "../src/index.ts";
import { atan2, cos, hypot, sin } from "../src/math.ts";

interface LegacyWorld {
  over: boolean;
  time: number;
  tanks: {
    x: number;
    y: number;
    a: number;
    alive: boolean;
    kills: number;
    cd: number;
    item: string;
  }[];
  bullets: number[][];
  mines: number[][];
  missiles: number[][];
  pickups: (number | string)[][];
}
interface Legacy {
  start(cfg: Record<string, unknown>): void;
  step(keys: string[]): void;
  world(): LegacyWorld;
}

const rng = { rng: 0 };

function loadLegacy(): Legacy {
  const html = readFileSync(
    new URL("../../../docs/legacy/prototype.html", import.meta.url),
    "utf8",
  );
  let code = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
  // Purely visual randomness must not consume gameplay randomness, as the core has none of it.
  const swap = (from: string, to: string) => {
    expect(code.split(from).length, `prototype no longer contains: ${from}`).toBe(2);
    code = code.replace(from, to);
  };
  swap("const a=Math.random()*6.283,s=sp*(.3+Math.random())", "const a=0,s=sp");
  swap("if(t.boost>0&&Math.random()<.4)", "if(false)");
  swap("if(Math.random()<.5)fx.push", "if(false)fx.push");
  code += `;globalThis.legacy={
    start(c){Object.assign(cfg,c,{sound:false,target:0});newRound();state='play'},
    step(keys){down.clear();for(const k of keys)down.add(k);if(state==='play')update(1/60)},
    world(){return{over:state==='over',time:elapsed,
      tanks:tanks.map(t=>({x:t.x,y:t.y,a:t.a,alive:t.alive,kills:t.kills,cd:t.cd,item:t.item?t.item.type+t.item.count:''})),
      bullets:bullets.map(b=>[b.x,b.y,b.vx,b.vy]),mines:mines.map(m=>[m.x,m.y,m.age]),
      missiles:missiles.map(m=>[m.x,m.y,m.a]),pickups:pickups.map(p=>[p.x,p.y,p.type])}}};`;

  // A stand-in for every DOM/canvas/audio object: any property or call yields itself.
  const anything: unknown = new Proxy(function () {}, {
    get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : anything),
    set: () => true,
    apply: () => anything,
    construct: () => anything as object,
  });
  const math = Object.create(null) as Math;
  for (const k of Object.getOwnPropertyNames(Math))
    Object.defineProperty(math, k, { value: Reflect.get(Math, k) as unknown, writable: true });
  // The core brings its own versions of these, see math.ts: same rules, other last bits.
  for (const [k, value] of Object.entries({ sin, cos, atan2, hypot }))
    Object.defineProperty(math, k, { value });
  Object.defineProperty(math, "random", { value: () => nextRandom(rng) });
  const names =
    "document addEventListener localStorage matchMedia setTimeout clearTimeout requestAnimationFrame performance Path2D";
  const sandbox: Record<string, unknown> = { Math: math };
  for (const n of names.split(" ")) sandbox[n] = anything;
  sandbox.window = sandbox;
  createContext(sandbox);
  runInContext(code, sandbox);
  return sandbox.legacy as Legacy;
}

function coreWorld(s: GameState): LegacyWorld {
  return {
    over: s.phase === "over",
    time: s.time,
    tanks: s.tanks.map((t) => ({
      x: t.x,
      y: t.y,
      a: t.a,
      alive: t.alive,
      kills: t.kills,
      cd: t.cooldown,
      item: t.item ? `${t.item.type}${t.item.count}` : "",
    })),
    bullets: s.bullets.map((b) => [b.x, b.y, b.vx, b.vy]),
    mines: s.mines.map((m) => [m.x, m.y, m.age]),
    missiles: s.missiles.map((m) => [m.x, m.y, m.a]),
    pickups: s.pickups.map((p) => [p.x, p.y, p.type]),
  };
}

const HELD = ["KeyW", "KeyA", "KeyS", "KeyD", "Space", "KeyG"];

function toInput(control: ControlMode, keys: string[]): TankInput {
  const on = (k: string) => keys.includes(k);
  const input = { move: on("KeyW"), fire: on("Space"), item: on("KeyG") };
  if (control !== "free") return input;
  const vx = Number(on("KeyD")) - Number(on("KeyA"));
  const vy = Number(on("KeyS")) - Number(on("KeyW"));
  const still = vx === 0 && vy === 0;
  return { ...input, move: !still, angle: still ? null : atan2(vy, vx) };
}

const MAPS: MapStyle[] = ["maze", "mixed", "open"];
const LEVELS: Difficulty[] = ["easy", "normal", "hard"];

/** Play 200 rounds with both engines. One file per control scheme, so that they run in parallel. */
export function comparePrototype(control: ControlMode): void {
  const legacy = loadLegacy();
  const seen = { missiles: 0, mines: 0, steps: 0 };
  for (let seed = 1; seed <= 200; seed++) {
    const diff = seed % 3;
    const map = MAPS[Math.floor(seed / 3) % 3] ?? "mixed";
    const human = seed % 2 === 0;
    const items = seed % 5 !== 0;
    rng.rng = seed;
    legacy.start({ ctrl: control, mode: human ? "play" : "watch", map, bots: 6, diff, items });
    const s = createGame(
      {
        rules: "classic",
        control,
        map,
        difficulty: LEVELS[diff] ?? "normal",
        items,
        bots: 6,
        humans: human ? [{ id: "p1", name: "Bạn", color: "#ffc815" }] : [],
      },
      seed,
    );
    const press = { rng: seed * 31 };
    let keys: string[] = [];
    for (let i = 0; i < 6000 && s.phase === "play"; i++) {
      if (i % 15 === 0) keys = HELD.filter(() => nextRandom(press) < 0.4);
      legacy.step(keys);
      step(s, withBots(s, { p1: toInput(control, keys) }));
      const expected = legacy.world();
      const actual = coreWorld(s);
      // Comparing text first keeps 100k+ steps fast; toEqual then explains a mismatch.
      if (JSON.stringify(actual) !== JSON.stringify(expected))
        expect(actual, `seed ${seed}, step ${i}`).toEqual(expected);
      seen.steps++;
      seen.missiles += s.missiles.length;
      seen.mines += s.mines.length;
    }
    expect(s.phase).toBe("over");
    expect(s.rng).toBe(rng.rng);
  }
  expect(seen.missiles).toBeGreaterThan(0);
  expect(seen.mines).toBeGreaterThan(0);
}
