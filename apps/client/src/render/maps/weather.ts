import { dot, ellipse, type Ctx } from "../shapes.ts";
import { glow } from "./bake.ts";
import { hash } from "./noise.ts";
import type { View, Weather } from "./types.ts";

/** The part of a number after the comma, also below 0. */
const wrap = (v: number) => ((v % 1) + 1) % 1;
const sizeOf = ({ x0, y0, x1, y1 }: View) => [x1 - x0, y1 - y0] as const;

/** How far rain drifts to the left for every unit that it falls. */
const SLANT = 0.2;

/** Rain in two layers, the nearer one longer, and rings where it falls on the ground. */
export function rain(drop: string, ring: string): Weather {
  const layers = [
    { from: 0, to: 110, length: 16, width: 1, alpha: 0.3 },
    { from: 110, to: 170, length: 30, width: 1.7, alpha: 0.34 },
  ];
  return {
    ground(g, view, time) {
      const [w, h] = sizeOf(view);
      g.strokeStyle = ring;
      g.lineWidth = 1.2;
      for (let i = 0; i < 70; i++) {
        const t = time * 1.6 + hash(i, 5) * 9;
        const [n, k] = [Math.floor(t), t % 1];
        g.globalAlpha = (1 - k) * 0.6;
        g.beginPath();
        g.ellipse(
          view.x0 + hash(i, n, 1) * w,
          view.y0 + hash(i, n, 2) * h,
          ...([2 + k * 9, 1 + k * 5, 0, 0, 7] as const),
        );
        g.stroke();
      }
      g.globalAlpha = 1;
    },
    sky(g, view, time) {
      const [w, h] = sizeOf(view);
      g.save();
      // All drops slant the same way. As rectangles they are next to nothing for a GPU, whereas a
      // single path of lines all over the screen would cost it more than all the rest.
      g.transform(1, 0, -SLANT, 1, 0, 0);
      g.fillStyle = drop;
      for (const { from, to, length, width, alpha } of layers) {
        g.globalAlpha = alpha;
        for (let i = from; i < to; i++) {
          const down = wrap(hash(i, 2) + time * (1.1 + length * 0.027));
          const x = view.x0 + wrap(hash(i, 1) - down * 0.12) * w;
          const y = view.y0 + down * (h + 60) - 30;
          g.fillRect(x + y * SLANT - width / 2, y, width, length);
        }
      }
      g.restore();
    },
  };
}

/** Thick snow in three layers: the nearer, the larger and faster. */
export function snowfall(flake: string): Weather {
  const layers = [
    { n: 90, r: 1.6, speed: 0.07, alpha: 0.8 },
    { n: 46, r: 2.8, speed: 0.12, alpha: 0.85 },
    { n: 14, r: 5.5, speed: 0.22, alpha: 0.5 },
  ];
  return {
    sky(g, view, time) {
      const [w, h] = sizeOf(view);
      for (const { n, r, speed, alpha } of layers) {
        g.globalAlpha = alpha;
        // One by one: a path that spans the whole screen is slow on a GPU.
        for (let i = 0; i < n; i++) {
          const sway = Math.sin(time * 0.8 + i) * 0.012;
          const x = view.x0 + wrap(hash(n, i) + time * speed * 0.7 + sway) * w;
          const y = view.y0 + wrap(hash(i, n) + time * speed) * h;
          dot(g, x, y, r, flake);
        }
      }
      g.globalAlpha = 1;
    },
  };
}

/** Clouds of dust, and tumbleweeds that hop along. */
export function duststorm(
  dust: string,
  [edge, twig]: readonly [edge: string, twig: string],
  shade: string,
): Weather {
  return {
    sky(g, view, time) {
      const [w, h] = sizeOf(view);
      for (let i = 0; i < 9; i++) {
        const along = wrap(hash(i, 1) + time * (0.05 + hash(i, 2) * 0.05));
        g.save();
        g.translate(view.x0 - 260 + along * (w + 520), view.y0 + hash(i, 3) * h);
        g.scale(2.3, 0.7);
        g.fillStyle = glow(g, 0, 0, 120, dust, 0.34);
        g.fillRect(-120, -120, 240, 240);
        g.restore();
      }
      for (let i = 0; i < 2; i++) {
        const x = view.x0 - 40 + wrap(time * 0.055 + i * 0.47) * (w + 80);
        const y = view.y0 + (0.3 + 0.42 * i) * h;
        ellipse(g, x + 6, y + 12, 13, 5, shade);
        g.save();
        g.translate(x, y - Math.abs(Math.sin(time * 3 + i)) * 16);
        g.rotate(time * 4);
        for (const [color, width] of [
          [edge, 3.4],
          [twig, 1.7],
        ] as const)
          for (let j = 0; j < 6; j++) {
            g.beginPath();
            g.ellipse(0, 0, 13, 4 + j * 1.6, j * 0.55, 0, 7);
            g.strokeStyle = color;
            g.lineWidth = width;
            g.stroke();
          }
        g.restore();
      }
    },
  };
}

/** A breeze that curls, and the sun that glitters on the sea. */
export function breeze(gust: string, glitter: string): Weather {
  return {
    sky(g, view, time) {
      const [w, h] = sizeOf(view);
      g.fillStyle = glitter;
      for (let i = 0; i < 90; i++) {
        const [x, y] = [view.x0 + hash(i, 1) * w, view.y0 + hash(i, 2) * h];
        const out = Math.max(-x, x - view.width, -y, y - view.height);
        const s = Math.sin(time * 2.4 + i * 1.7) * 6;
        if (out < 60 || s <= 0) continue;
        g.beginPath();
        for (let j = 0; j < 8; j++) {
          const [a, r] = [(j * Math.PI) / 4, j % 2 ? s * 0.28 : s];
          g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        }
        g.fill();
      }
      g.strokeStyle = gust;
      g.lineWidth = 2;
      for (let i = 0; i < 9; i++) {
        const along = wrap(hash(i, 4) + time * 0.11);
        const [x, y] = [view.x0 + along * w, view.y0 + hash(i, 5) * h];
        g.globalAlpha = Math.sin(along * Math.PI) * 0.6;
        g.beginPath();
        g.moveTo(x - 60, y);
        g.bezierCurveTo(x - 20, y - 14, x + 20, y + 12, x + 60, y - 4);
        g.bezierCurveTo(x + 76, y - 10, x + 70, y - 22, x + 60, y - 17);
        g.stroke();
      }
      g.globalAlpha = 1;
    },
  };
}

/** Share of its time that a rocket climbs before it bursts. */
const CLIMB = 0.35;

/** Rockets, one after the other, that light up the arena in their colours. */
export function fireworks(trail: string, colors: readonly string[]): Weather {
  const rockets = (view: View, time: number) => {
    const [w, h] = sizeOf(view);
    return Array.from({ length: 4 }, (_, i) => {
      const t = time * 0.36 + i / 4;
      const [n, k] = [Math.floor(t), t % 1];
      return {
        ...{ n, k, color: colors[(n * 3 + i) % colors.length] ?? trail },
        x: view.x0 + (0.08 + 0.84 * hash(n, i, 7)) * w,
        y: view.y0 + (0.1 + 0.55 * hash(n, i, 9)) * h,
      };
    });
  };
  return {
    sky(g, view, time) {
      g.save();
      g.globalCompositeOperation = "lighter";
      for (const { x, y, n, k, color } of rockets(view, time)) {
        if (k < CLIMB) paintRocket(g, x, y + (1 - k / CLIMB) * 260, trail);
        else paintBurst(g, x, y, (k - CLIMB) / (1 - CLIMB), n, color);
      }
      g.restore();
    },
    lights: (view, time) =>
      rockets(view, time)
        .filter(({ k }) => k > CLIMB && k < 0.85)
        .map(({ x, y, k, color }) => ({
          ...{ x, y, r: 330, color },
          strength: 0.75 * (1 - (k - CLIMB) / 0.5),
        })),
  };
}

function paintRocket(g: Ctx, x: number, y: number, color: string): void {
  g.globalAlpha = 0.9;
  g.strokeStyle = color;
  g.lineWidth = 2.2;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x, y + 26);
  g.stroke();
}

/** `k`: from 0, when it bursts, to 1, when it is gone. */
function paintBurst(g: Ctx, x: number, y: number, k: number, turn: number, color: string): void {
  const r = 84 * (1 - (1 - k) ** 3);
  g.globalAlpha = (1 - k) ** 1.3 * 0.85;
  g.strokeStyle = color;
  g.lineWidth = 2.4 * (1 - k) + 0.6;
  g.beginPath();
  for (const [rays, share] of [
    [16, 1],
    [9, 0.55],
  ] as const)
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2 + turn;
      const [dx, dy] = [Math.cos(a) * r * share, Math.sin(a) * r * share + k * k * 22];
      g.moveTo(x + dx * 0.68, y + dy * 0.68);
      g.lineTo(x + dx, y + dy);
    }
  g.stroke();
  dot(g, x, y, 3 * (1 - k), color);
}
