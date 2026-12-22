export type Action = "left" | "right" | "up" | "down" | "fire" | "item";
export type KeyMap = Record<Action, readonly string[]>;

/** Virtual key codes sent by the on-screen buttons. */
export const TOUCH = { move: "TouchMove", fire: "TouchFire", item: "TouchItem" } as const;

/** One player: both hands' keys work. Codes are `KeyboardEvent.code`. */
export const SOLO_KEYS: KeyMap = {
  left: ["KeyA", "ArrowLeft"],
  right: ["KeyD", "ArrowRight"],
  up: ["KeyW", "ArrowUp"],
  down: ["KeyS", "ArrowDown"],
  fire: ["Space", "KeyF", "Enter", TOUCH.fire],
  item: ["KeyG", "KeyE", "Slash", "ShiftLeft", "ShiftRight", TOUCH.item],
};

/** Two players sharing a keyboard. */
export const DUO_KEYS: { p1: KeyMap; p2: KeyMap } = {
  p1: {
    left: ["KeyA"],
    right: ["KeyD"],
    up: ["KeyW"],
    down: ["KeyS"],
    fire: ["KeyF"],
    item: ["KeyG"],
  },
  p2: {
    left: ["ArrowLeft"],
    right: ["ArrowRight"],
    up: ["ArrowUp"],
    down: ["ArrowDown"],
    fire: ["Enter"],
    item: ["Slash", "ShiftRight"],
  },
};

export const PAUSE_KEYS: readonly string[] = ["KeyP", "Escape"];

/** Keys that would otherwise scroll the page or press a focused button. */
export const CAPTURED_KEYS: readonly string[] = [
  "Space",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Slash",
  "Enter",
];
