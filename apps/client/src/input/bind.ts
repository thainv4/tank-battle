import type { Controls } from "./controls.ts";
import { CAPTURED_KEYS, PAUSE_KEYS, TOUCH } from "./keymap.ts";

/**
 * Wire keyboard events. `isPlaying` tells whether game keys should be taken from the page, and
 * `isTaken` whether something else on it needs all of them.
 */
export function bindKeyboard(
  controls: Controls,
  isPlaying: () => boolean,
  isTaken: () => boolean,
  onPause: () => void,
): void {
  addEventListener("keydown", (e) => {
    if (isTaken()) return;
    if (e.repeat) {
      if (isPlaying() && CAPTURED_KEYS.includes(e.code)) e.preventDefault();
      return;
    }
    if (PAUSE_KEYS.includes(e.code)) onPause();
    if (!isPlaying()) return;
    if (CAPTURED_KEYS.includes(e.code)) e.preventDefault();
    controls.press(e.code);
  });
  addEventListener("keyup", (e) => {
    controls.release(e.code);
  });
  addEventListener("blur", () => {
    controls.reset();
  });
}

/** What still needs the click that follows a tap. The round buttons work by pointer events alone. */
const CLICKABLE = "button:not(.rb), dialog";

/**
 * Keep the page from zooming under quick thumbs. `touch-action` in style.css does it by itself in
 * most browsers, but Safari on iPhones and iPads does not always follow it.
 */
export function blockZoom(isInMatch: () => boolean): void {
  document.addEventListener(
    "touchend",
    (e) => {
      if (!isInMatch() || !e.cancelable) return;
      if (e.target instanceof Element && e.target.closest(CLICKABLE)) return;
      e.preventDefault();
    },
    { passive: false },
  );
  // Safari's own events for two fingers; no other browser sends them.
  for (const type of ["gesturestart", "gesturechange"])
    document.addEventListener(
      type,
      (e) => {
        if (isInMatch()) e.preventDefault();
      },
      { passive: false },
    );
}

/** Wire the on-screen buttons and the joystick. */
export function bindTouch(
  controls: Controls,
  els: {
    move: HTMLElement;
    fire: HTMLElement;
    item: HTMLElement;
    joy: HTMLElement;
    knob: HTMLElement;
  },
): void {
  hold(els.move, TOUCH.move);
  hold(els.fire, TOUCH.fire);
  hold(els.item, TOUCH.item);
  bindStick(els.joy, els.knob);

  function hold(el: HTMLElement, code: string): void {
    el.addEventListener("pointerdown", (e) => {
      el.setPointerCapture(e.pointerId);
      el.classList.add("on");
      controls.press(code);
    });
    for (const type of ["pointerup", "pointercancel"] as const)
      el.addEventListener(type, () => {
        el.classList.remove("on");
        controls.release(code);
      });
  }

  function bindStick(joy: HTMLElement, knob: HTMLElement): void {
    const rimGap = 12;
    let pointer: number | null = null;
    const move = (e: PointerEvent) => {
      const r = joy.getBoundingClientRect();
      const reach = r.width / 2 - rimGap;
      let dx = e.clientX - (r.left + r.width / 2);
      let dy = e.clientY - (r.top + r.height / 2);
      const k = Math.min(1, reach / (Math.hypot(dx, dy) || 1));
      dx *= k;
      dy *= k;
      controls.stick.x = dx / reach;
      controls.stick.y = dy / reach;
      knob.style.transform = `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`;
    };
    joy.addEventListener("pointerdown", (e) => {
      pointer = e.pointerId;
      joy.setPointerCapture(e.pointerId);
      move(e);
    });
    joy.addEventListener("pointermove", (e) => {
      if (e.pointerId === pointer) move(e);
    });
    for (const type of ["pointerup", "pointercancel"] as const)
      joy.addEventListener(type, (e) => {
        if (e.pointerId !== pointer) return;
        pointer = null;
        controls.stick.x = controls.stick.y = 0;
        knob.style.transform = "translate(-50%,-50%)";
      });
  }
}
