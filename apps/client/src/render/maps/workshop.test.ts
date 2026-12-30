import { ARENA } from "@tank/core";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { recorder } from "../test-canvas.ts";
import type { Painting } from "./painting.ts";
import type { View } from "./types.ts";
import { Workshop } from "./workshop.ts";

const view: View = {
  ...{ width: ARENA.width, height: ARENA.height, scale: 0.1, w: 100, h: 70 },
  ...{ x0: -60, y0: -70, x1: 940, y1: 630 },
};
const orderOf = (seed: number) => ({ view, walls: [], seed });
const picture = () => ({ width: 100, height: 70, close: vi.fn() });

/** Stands in for the browser's worker, and answers when the test says so. */
class FakeWorker extends EventTarget {
  readonly seeds: number[] = [];
  postMessage({ seed }: { seed: number }): void {
    this.seeds.push(seed);
  }
  answer(): void {
    const data = { floor: picture(), solids: picture(), ground: picture(), lights: [] };
    this.dispatchEvent(new MessageEvent("message", { data }));
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  const createElement = () => ({ width: 0, height: 0, getContext: () => recorder().g });
  vi.stubGlobal("document", { createElement });
  vi.stubGlobal("OffscreenCanvas", vi.fn());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const setUp = () => {
  const worker = new FakeWorker();
  const shop = new Workshop(() => worker as unknown as Worker);
  const done: number[] = [];
  const order = (seed: number) => {
    shop.order("jungle", orderOf(seed), () => done.push(seed));
  };
  return { worker, order, done };
};

test("the worker gets one order at a time, and only the latest of those that wait", () => {
  const { worker, order, done } = setUp();
  order(1);
  order(2);
  vi.runAllTimers();
  expect(worker.seeds).toEqual([2]);
  order(3);
  order(4);
  vi.runAllTimers();
  expect(worker.seeds).toEqual([2]);
  worker.answer();
  expect(done).toEqual([2]);
  expect(worker.seeds).toEqual([2, 4]);
  worker.answer();
  expect(done).toEqual([2, 4]);
});

test("without a worker that can paint, the map is painted all the same", () => {
  const { worker, order, done } = setUp();
  order(1);
  vi.runAllTimers();
  worker.dispatchEvent(new Event("error"));
  expect(done).toEqual([1]);
  order(2);
  vi.runAllTimers();
  expect(done).toEqual([1, 2]);
  expect(worker.seeds).toEqual([1]);

  vi.stubGlobal("OffscreenCanvas", undefined);
  let painting: Painting | null = null;
  new Workshop(() => {
    throw new Error("must not be asked for");
  }).order("jungle", orderOf(1), (p) => (painting = p));
  vi.runAllTimers();
  expect(painting).not.toBeNull();
});
