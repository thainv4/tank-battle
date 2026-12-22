import { test } from "vitest";
import { comparePrototype } from "./legacy-parity.ts";

test("spin: 200 rounds identical to the prototype on every step", () => {
  comparePrototype("spin");
});
