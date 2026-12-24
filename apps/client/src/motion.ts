import type { Motion } from "./settings.ts";

const system = matchMedia("(prefers-reduced-motion: reduce)");
let chosen: Motion = "auto";

/** Whether to leave out shaking, zooming, slow motion and animations. */
export function isCalm(): boolean {
  return chosen === "auto" ? system.matches : chosen === "less";
}

/** Take over the setting; style.css reads the answer from `html[data-calm]`. */
export function setMotion(motion: Motion): void {
  chosen = motion;
  show();
}

function show(): void {
  document.documentElement.toggleAttribute("data-calm", isCalm());
}
system.addEventListener("change", show);
