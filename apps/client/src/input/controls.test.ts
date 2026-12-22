import { expect, test } from "vitest";
import { Controls } from "./controls.ts";
import { TOUCH } from "./keymap.ts";

test("a tap shorter than one step is still seen, exactly once", () => {
  const c = new Controls();
  c.press("Space");
  c.release("Space");
  expect(c.read("solo", "spin").p1?.fire).toBe(true);
  expect(c.read("solo", "spin").p1?.fire).toBe(false);
});

test("solo accepts both hands and the touch buttons", () => {
  for (const code of ["KeyW", "ArrowUp", TOUCH.move]) {
    const c = new Controls();
    c.press(code);
    expect(c.read("solo", "spin").p1).toEqual({ move: true, fire: false, item: false });
  }
});

test("duo keeps the two halves of the keyboard apart", () => {
  const c = new Controls();
  c.press("KeyW");
  c.press("Enter");
  expect(c.read("duo", "spin")).toEqual({
    p1: { move: true, fire: false, item: false },
    p2: { move: false, fire: true, item: false },
  });
});

test("free: keys give a heading; a gentle stick push turns without driving", () => {
  const c = new Controls();
  c.press("KeyS");
  expect(c.read("solo", "free").p1).toMatchObject({ move: true, angle: Math.PI / 2 });
  c.release("KeyS");
  expect(c.read("solo", "free").p1).toMatchObject({ move: false, angle: null });
  c.stick.x = 0.4;
  expect(c.read("solo", "free").p1).toMatchObject({ move: false, angle: 0 });
  c.stick.x = 1;
  expect(c.read("solo", "free").p1).toMatchObject({ move: true, angle: 0 });
});

test("watch mode controls nobody", () => {
  expect(new Controls().read("watch", "spin")).toEqual({});
});
