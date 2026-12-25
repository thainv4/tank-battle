const icon = (stroke: string, fill = "", width = 3.6): string =>
  `<svg viewBox="-12 -12 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${
    fill && `<path d="${fill}" fill="currentColor" stroke-width="2"/>`
  }<path d="${stroke}"/></svg>`;

const SPEAKER = "M-10 -3.5H-6L-1 -8V8L-6 3.5H-10Z";

/** Static markup for the toolbar buttons. */
export const ICONS = {
  pause: icon("M-4.5 -6V6M4.5 -6V6"),
  play: icon("", "M-5 -7.5L7 0L-5 7.5Z"),
  sound: icon("M4 -3.5A5 5 0 0 1 4 3.5M7.5 -6.5A9 9 0 0 1 7.5 6.5", SPEAKER),
  mute: icon("M4 -3.5L10 3.5M10 -3.5L4 3.5", SPEAKER),
  /** A cog with eight teeth; the hole turns the other way round, which leaves it open. */
  gear: icon(
    "",
    "M6.3 -2L9.8 -1.8L9.8 1.8L6.3 2L5.9 3L8.2 5.7L5.7 8.2L3 5.9L2 6.3L1.8 9.8L-1.8 9.8L-2 6.3L-3 5.9L-5.7 8.2L-8.2 5.7L-5.9 3L-6.3 2L-9.8 1.8L-9.8 -1.8L-6.3 -2L-5.9 -3L-8.2 -5.7L-5.7 -8.2L-3 -5.9L-2 -6.3L-1.8 -9.8L1.8 -9.8L2 -6.3L3 -5.9L5.7 -8.2L8.2 -5.7L5.9 -3ZM3.6 0A3.6 3.6 0 1 0 -3.6 0A3.6 3.6 0 1 0 3.6 0Z",
  ),
  globe: icon(
    "M-9.5 0A9.5 9.5 0 1 0 9.5 0A9.5 9.5 0 1 0 -9.5 0M-9.5 0H9.5M0 -9.5C5 -4 5 4 0 9.5C-5 4 -5 -4 0 -9.5",
    "",
    2.6,
  ),
  /** Two sliders. */
  tune: icon(
    "M-10 -5H0M8 -5H10M-10 5H-8M0 5H10M1 -5A3.2 3.2 0 1 0 7.4 -5A3.2 3.2 0 1 0 1 -5M-7 5A3.2 3.2 0 1 0 -.6 5A3.2 3.2 0 1 0 -7 5",
    "",
    2.6,
  ),
  person: icon(
    "M-8.5 9.5C-8 -1 8 -1 8.5 9.5",
    "M4.5 -5A4.5 4.5 0 1 1 -4.5 -5A4.5 4.5 0 1 1 4.5 -5Z",
  ),
  back: icon("M3.5 -7L-3.5 0L3.5 7"),
  cup: icon(
    "M-5.5 -9H5.5V-3A5.5 5.5 0 0 1 -5.5 -3ZM-5.5 -7H-9.5C-9.5 -3 -8 -1.5 -5 -1M5.5 -7H9.5C9.5 -3 8 -1.5 5 -1M0 3V8.5M-4.5 9H4.5",
    "",
    2.6,
  ),
  share: icon("M0 3V-9.5M-4.5 -5.5L0 -10L4.5 -5.5M-5 -1H-8V9.5H8V-1H5", "", 2.6),
  lock: icon("M-4.5 -1V-5A4.5 4.5 0 0 1 4.5 -5V-1", "M-7 -1H7V9H-7Z", 3),
  menu: icon("M-8 -6.5H8M-8 0H8M-8 6.5H8"),
};
