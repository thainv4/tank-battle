const icon = (stroke: string, fill = ""): string =>
  `<svg viewBox="-12 -12 24 24" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${
    fill && `<path d="${fill}" fill="currentColor" stroke-width="2"/>`
  }<path d="${stroke}"/></svg>`;

const SPEAKER = "M-10 -3.5H-6L-1 -8V8L-6 3.5H-10Z";

/** Static markup for the toolbar buttons. */
export const ICONS = {
  pause: icon("M-4.5 -6V6M4.5 -6V6"),
  play: icon("", "M-5 -7.5L7 0L-5 7.5Z"),
  sound: icon("M4 -3.5A5 5 0 0 1 4 3.5M7.5 -6.5A9 9 0 0 1 7.5 6.5", SPEAKER),
  mute: icon("M4 -3.5L10 3.5M10 -3.5L4 3.5", SPEAKER),
  menu: icon("M-8 -6.5H8M-8 0H8M-8 6.5H8"),
};
