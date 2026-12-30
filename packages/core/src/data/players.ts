/** Every colour a tank can have, no two alike. The bots' own come last. */
export const TANK_COLORS = [
  { id: "gold", color: "#ffc815" },
  { id: "pink", color: "#ff8fd0" },
  { id: "green", color: "#22c98b" },
  { id: "brown", color: "#b98052" },
  { id: "lime", color: "#9fe04a" },
  { id: "sky", color: "#9ddcff" },
  { id: "orange", color: "#ff8a3c" },
  { id: "blue", color: "#3f8cff" },
  { id: "slate", color: "#4a5169" },
  { id: "teal", color: "#12c2c9" },
  { id: "red", color: "#ff4d5e" },
  { id: "purple", color: "#a65cf0" },
] as const;

export type TankColorId = (typeof TANK_COLORS)[number]["id"];

/** Colours for those who did not choose one, in this order. Distinct from every bot colour. */
export const PLAYER_COLORS: readonly string[] = TANK_COLORS.slice(0, 6).map((c) => c.color);

/** Whether something, possibly from the network, is a colour that people may choose. */
export function isTankColor(raw: unknown): raw is string {
  return TANK_COLORS.some((c) => c.color === raw);
}
