import { randomInt } from "node:crypto";

const WHO = ["Thỏ", "Gấu", "Cáo", "Mèo", "Hổ", "Rùa", "Sóc", "Cú", "Voi", "Nhím"];
const HOW = ["Nhanh", "Lì", "Vui", "Gan", "Khéo", "Tinh", "Bự", "Chăm"];

/** A name for somebody who did not choose one, such as "Cáo Lì 482". */
export function randomName(): string {
  const pick = (list: readonly string[]) => list[randomInt(list.length)] ?? "";
  return `${pick(WHO)} ${pick(HOW)} ${randomInt(100, 1000)}`;
}
