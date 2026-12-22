import { test } from "vitest";
import { comparePrototype } from "./legacy-parity.ts";

test("spinrev: 200 rounds identical to the prototype on every step", () => {
  comparePrototype("spinrev");
});
