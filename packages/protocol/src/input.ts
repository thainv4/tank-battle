import type { TankInput } from "@tank/core";

/** `[seq, tick, buttons, angle?]`; the angle is in milliradians, `free` control only. */
export type InputWire = [seq: number, tick: number, buttons: number, angle?: number];

export interface TimedInput {
  /** Counts the inputs of one player; the server reports the last one it applied. */
  seq: number;
  /** Server tick at which the player meant it to take effect. */
  tick: number;
  input: TankInput;
}

const MOVE = 1;
const FIRE = 2;
const ITEM = 4;
const ALL = MOVE | FIRE | ITEM;
const ANGLE_SCALE = 1000;
const MAX_ANGLE = Math.ceil(Math.PI * ANGLE_SCALE);

/** Round the angle the way it travels, so that client and server compute with the same number. */
export function quantizeInput(input: TankInput): TankInput {
  const { move, fire, item, angle } = input;
  if (angle === undefined || angle === null) return { move, fire, item };
  return { move, fire, item, angle: Math.round(angle * ANGLE_SCALE) / ANGLE_SCALE };
}

export function encodeInput({ seq, tick, input }: TimedInput): InputWire {
  const buttons = (input.move ? MOVE : 0) | (input.fire ? FIRE : 0) | (input.item ? ITEM : 0);
  const { angle } = input;
  if (angle === undefined || angle === null) return [seq, tick, buttons];
  return [seq, tick, buttons, Math.round(angle * ANGLE_SCALE)];
}

/** Decode an input that came over the network; null when it is malformed in any way. */
export function parseInput(raw: unknown): TimedInput | null {
  if (!Array.isArray(raw) || raw.length < 3 || raw.length > 4) return null;
  const [seq, tick, buttons, angle] = raw as unknown[];
  if (!isCount(seq) || !isCount(tick) || !isCount(buttons) || buttons > ALL) return null;
  const input: TankInput = {
    move: (buttons & MOVE) !== 0,
    fire: (buttons & FIRE) !== 0,
    item: (buttons & ITEM) !== 0,
  };
  if (raw.length === 4) {
    if (typeof angle !== "number" || !Number.isInteger(angle) || Math.abs(angle) > MAX_ANGLE)
      return null;
    input.angle = angle / ANGLE_SCALE;
  }
  return { seq, tick, input };
}

function isCount(n: unknown): n is number {
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
}
