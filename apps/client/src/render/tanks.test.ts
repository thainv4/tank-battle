import { LOOKS, PLAIN_LOOK, type Look } from "@tank/protocol";
import { describe, expect, it } from "vitest";
import type { TankPose } from "./model.ts";
import { Stand } from "./solid.ts";
import { paintTank } from "./tanks.ts";
import { recorder } from "./test-canvas.ts";

const models = Object.keys(LOOKS.model) as Look["model"][];

describe.each(models)("model %s", (model) => {
  const drawn = (pose: TankPose = {}) => {
    const { g, calls } = recorder();
    paintTank(g, "#3f8cff", { look: { ...PLAIN_LOOK, model }, ...pose });
    return calls.join("\n");
  };

  it("is a flat picture in the menu, and a solid thing in the arena", () => {
    expect(drawn()).not.toBe(drawn({ turn: 0 }));
    expect(drawn({ turn: 0 })).not.toBe(drawn({ turn: 1 }));
    expect(drawn({ turn: 1 })).not.toMatch(/NaN|null/);
  });

  it("shows the recoil, lost lives and what it wears", () => {
    const plain = drawn({ turn: 1 });
    expect(drawn({ turn: 1, kick: 1 })).not.toBe(plain);
    expect(drawn({ turn: 1, hurt: 1 })).not.toBe(plain);
    expect(drawn({ turn: 1, hurt: 2 })).not.toBe(drawn({ turn: 1, hurt: 1 }));
    for (const pattern of ["stripes", "star"] as const)
      expect(drawn({ turn: 1, look: { ...PLAIN_LOOK, model, pattern } })).not.toBe(plain);
  });

  it("leaves the canvas as it was", () => {
    const calls = drawn({ turn: 2, hurt: 2 }).split("\n");
    const count = (name: string) => calls.filter((c) => c.startsWith(`${name}(`)).length;
    expect(count("save")).toBe(count("restore"));
  });
});

describe("stand", () => {
  it("lifts things up the screen, whichever way the tank looks", () => {
    for (const turn of [0, 1, 2.5, -1.3]) {
      const { g, calls } = recorder();
      new Stand(g, turn).at(10, () => undefined);
      const move = calls.find((c) => c.startsWith("translate(")) ?? "";
      const [x = 0, y = 0] = move.slice(10, -1).split(",").map(Number);
      // Turned with the tank, as the canvas is.
      expect(x * Math.cos(turn) - y * Math.sin(turn)).toBeCloseTo(0);
      expect(x * Math.sin(turn) + y * Math.cos(turn)).toBeCloseTo(-10);
    }
  });

  it("knows what is in front for the viewer", () => {
    const { g } = recorder();
    expect(new Stand(g, Math.PI / 2).isNear(1, 0)).toBe(true); // looks at the viewer
    expect(new Stand(g, -Math.PI / 2).isNear(1, 0)).toBe(false);
    expect(new Stand(g, undefined).isNear(1, 1)).toBe(false); // a picture has no depth
  });
});
