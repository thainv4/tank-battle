const TAU = Math.PI * 2;

/*
 * JavaScript leaves the last bits of `Math.sin`, `cos`, `atan2` and `hypot` to each engine, and a
 * game played again elsewhere drifts apart from one wrong bit. These use only + - * / and `sqrt`,
 * which IEEE 754 fixes exactly. Method and constants are those of fdlibm (Sun Microsystems, 1993).
 */

/** π/2 in two parts, the first with few enough bits that small multiples of it are exact. */
const HALF_PI_HIGH = 1.57079632673412561417;
const HALF_PI_LOW = 6.07710050650619224932e-11;

function sinKernel(x: number): number {
  const z = x * x;
  const tail =
    8.33333333332248946124e-3 +
    z *
      (-1.98412698298579493134e-4 +
        z *
          (2.75573137070700676789e-6 +
            z * (-2.50507602534068634195e-8 + z * 1.58969099521155010221e-10)));
  return x + z * x * (-1.66666666666666324348e-1 + z * tail);
}

function cosKernel(x: number): number {
  const z = x * x;
  const tail =
    4.16666666666666019037e-2 +
    z *
      (-1.38888888888741095749e-3 +
        z *
          (2.48015872894767294178e-5 +
            z *
              (-2.75573143513906633035e-7 +
                z * (2.0875723212981748279e-9 + z * -1.13596475577881948265e-11))));
  return 1 - (0.5 * z - z * z * tail);
}

/** sin(x) shifted by `quarter` quarter turns. Good for the angles of a game: up to about 1e5. */
function wave(x: number, quarter: number): number {
  const n = Math.floor(x / (Math.PI / 2) + 0.5);
  const rest = x - n * HALF_PI_HIGH - n * HALF_PI_LOW;
  const turn = (((n + quarter) % 4) + 4) % 4;
  const value = turn % 2 ? cosKernel(rest) : sinKernel(rest);
  return turn < 2 ? value : -value;
}
export const sin = (x: number): number => wave(x, 0);
export const cos = (x: number): number => wave(x, 1);

const ATAN = [
  ...[3.33333333333329318027e-1, -1.99999999998764832476e-1, 1.42857142725034663711e-1],
  ...[-1.1111110405462355788e-1, 9.09088713343650656196e-2, -7.69187620504482999495e-2],
  ...[6.66107313738753120669e-2, -5.83357013379057348645e-2, 4.97687799461593236017e-2],
  ...[-3.6531572744216915527e-2, 1.62858201153657823623e-2],
] as const;

/** atan of x >= 0, by reduction to a small argument around a known value. */
function atan(x: number): number {
  let base = 0;
  let t = x;
  if (x >= 2.4375) {
    base = Math.PI / 2;
    t = -1 / x;
  } else if (x >= 1.1875) {
    base = 9.82793723247329054082e-1;
    t = (x - 1.5) / (1 + 1.5 * x);
  } else if (x >= 0.6875) {
    base = Math.PI / 4;
    t = (x - 1) / (x + 1);
  } else if (x >= 0.4375) {
    base = 4.63647609000806093515e-1;
    t = (2 * x - 1) / (2 + x);
  }
  const z = t * t;
  let sum = 0;
  for (let i = ATAN.length - 1; i >= 0; i--) sum = (ATAN[i] ?? 0) + z * sum;
  return base + (t - t * z * sum);
}

export function atan2(y: number, x: number): number {
  if (x === 0 && y === 0) return 0;
  const steep = Math.abs(y) > Math.abs(x);
  const flat = steep ? atan(Math.abs(x / y)) : atan(Math.abs(y / x));
  const first = steep ? Math.PI / 2 - flat : flat;
  const half = x < 0 ? Math.PI - first : first;
  return y < 0 ? -half : half;
}

export function hypot(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}

/** Clamp `v` to [lo, hi]. */
export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Signed shortest rotation from angle `b` to angle `a`, in [-π, π]. */
export function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}

/** Distance between two points. */
export function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return hypot(a.x - b.x, a.y - b.y);
}
