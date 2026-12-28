import { expect, test } from "vitest";
import { Pace } from "./pace.ts";

const run = (pace: Pace, frames: number, seconds: number) => {
  for (let i = 0; i < frames; i++) pace.add(seconds);
};

test("a device that keeps up is left alone, whatever happens now and then", () => {
  const pace = new Pace();
  for (let i = 0; i < 20; i++) {
    run(pace, 60, 1 / 60);
    run(pace, 5, 0.1);
  }
  run(pace, 300, 1 / 45);
  expect(pace.level).toBe(0);
});

test("a device that stumbles again and again is slow, too", () => {
  const mixed = (slow: number) => {
    const pace = new Pace();
    for (let i = 0; i < 200; i++) pace.add(i % 20 < slow ? 1 / 30 : 1 / 60);
    return pace.level;
  };
  expect(mixed(2)).toBe(0);
  expect(mixed(6)).toBeGreaterThan(0);
});

test("a window behind another one says nothing about the device", () => {
  const pace = new Pace();
  run(pace, 300, 1);
  expect(pace.level).toBe(0);
});

test("a slow one gets less to do, step by step, until it is told to try again", () => {
  const pace = new Pace();
  run(pace, 25, 1 / 25);
  expect(pace.level).toBe(0);
  run(pace, 20, 1 / 25);
  expect(pace.level).toBe(1);
  run(pace, 180, 1 / 60);
  expect(pace.level).toBe(1); // it is fast because there is less to do
  run(pace, 60, 1 / 25);
  expect(pace.level).toBe(2);
  pace.reset();
  expect(pace.level).toBe(0);
});

test("the slowest devices do not wait any longer than the others", () => {
  for (const fps of [3, 8, 15, 30]) {
    const pace = new Pace();
    run(pace, Math.ceil(fps * 2), 1 / fps);
    expect(pace.level).toBeGreaterThan(0);
  }
});
