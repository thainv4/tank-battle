import { expect, it } from "vitest";
import { checkPassword, hashPassword } from "./passwords.ts";

it("recognises only the right password", async () => {
  const stored = await hashPassword("xe tăng 123");
  expect(stored).not.toContain("xe");
  expect(stored.length).toBeLessThan(255);
  expect(await checkPassword("xe tăng 123", stored)).toBe(true);
  expect(await checkPassword("xe tang 123", stored)).toBe(false);
  expect(await checkPassword("xe tăng 123", null)).toBe(false);
  expect(await hashPassword("xe tăng 123")).not.toBe(stored);
});

it("does not mind how a keyboard composes Vietnamese letters", async () => {
  const stored = await hashPassword("Việt Nam".normalize("NFC"));
  expect(await checkPassword("Việt Nam".normalize("NFD"), stored)).toBe(true);
});
