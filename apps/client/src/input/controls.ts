import type { ControlMode, TankInput } from "@tank/core";
import type { Mode } from "../settings.ts";
import { DUO_KEYS, SOLO_KEYS, TOUCH, type Action, type KeyMap } from "./keymap.ts";

/** Stick deflection needed to turn, and to also drive. */
const STICK_TURN = 0.22;
const STICK_DRIVE = 0.55;

/** Collects key, button and stick state and turns it into `TankInput`. */
export class Controls {
  readonly stick = { x: 0, y: 0 };
  /** How far the arena is turned on the screen: "up" has to be up there, not in the game. */
  turn = 0;
  private readonly held = new Set<string>();
  /** Pressed since the last read, so that a tap shorter than a step still counts. */
  private readonly tapped = new Set<string>();

  press(code: string): void {
    this.held.add(code);
    this.tapped.add(code);
  }

  release(code: string): void {
    this.held.delete(code);
  }

  reset(): void {
    this.held.clear();
    this.tapped.clear();
    this.stick.x = this.stick.y = 0;
  }

  /** Inputs for every local human, keyed by tank id. */
  read(mode: Mode, control: ControlMode): Record<string, TankInput> {
    const out: Record<string, TankInput> = {};
    if (mode === "solo") out.p1 = this.readPlayer(SOLO_KEYS, control, true);
    else {
      out.p1 = this.readPlayer(DUO_KEYS.p1, control, false);
      out.p2 = this.readPlayer(DUO_KEYS.p2, control, false);
    }
    this.tapped.clear();
    return out;
  }

  private isDown(code: string): boolean {
    return this.held.has(code) || this.tapped.has(code);
  }

  private readPlayer(keys: KeyMap, control: ControlMode, touch: boolean): TankInput {
    const on = (action: Action) => keys[action].some((code) => this.isDown(code));
    const fire = on("fire");
    const item = on("item");
    if (control !== "free")
      return { move: on("up") || (touch && this.isDown(TOUCH.move)), fire, item };

    const x = (touch ? this.stick.x : 0) + Number(on("right")) - Number(on("left"));
    const y = (touch ? this.stick.y : 0) + Number(on("down")) - Number(on("up"));
    const push = Math.hypot(x, y);
    return {
      move: push > STICK_DRIVE,
      fire,
      item,
      angle: push > STICK_TURN ? headingOf(Math.atan2(y, x) - this.turn) : null,
    };
  }
}

/** The same angle from -π to π, as `atan2` has it: the server turns down larger ones. */
const headingOf = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
