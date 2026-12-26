import type { Ctx } from "./shapes.ts";

/** For tests: a context that writes down what it is told to draw. */
export function recorder(): { g: Ctx; calls: string[] } {
  const calls: string[] = [];
  const note = (name: string, args: unknown[]) => {
    calls.push(`${name}(${args.map((a) => JSON.stringify(a)).join()})`);
  };
  const gradient = {
    addColorStop: (...args: unknown[]) => {
      note("stop", args);
    },
  };
  const g = new Proxy<Record<string, unknown>>(
    {
      globalAlpha: 1,
      createLinearGradient: () => gradient,
      createRadialGradient: () => gradient,
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    },
    {
      get: (own, name: string) =>
        own[name] ??
        ((...args: unknown[]) => {
          note(name, args);
        }),
      set: (_, name: string, value) => {
        note(name, [value]);
        return true;
      },
    },
  );
  return { g: g as unknown as Ctx, calls };
}
