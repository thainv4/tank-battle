import { OUTLINE, type Ctx } from "./shapes.ts";

export const fontOf = (size: number): string =>
  `400 ${size}px "Paytone One",Nunito,system-ui,sans-serif`;

/** Centred text with an optional outline. */
export function drawText(
  g: Ctx,
  text: string,
  x: number,
  y: number,
  size: number,
  fill: string,
  outlineWidth = 0,
  outline = OUTLINE,
): void {
  g.font = fontOf(size);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  if (outlineWidth) {
    g.lineWidth = outlineWidth;
    g.strokeStyle = outline;
    g.strokeText(text, x, y);
  }
  g.fillStyle = fill;
  g.fillText(text, x, y);
}
