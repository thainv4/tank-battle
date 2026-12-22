import { expect, test } from "@playwright/test";
import { DAILY } from "@tank/protocol";

test("the daily challenge is played, checked by the service, and leads to the board", async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  let sent = 0;
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  await page.route("**/daily/runs", async (route) => {
    sent++;
    await held;
    await route.continue();
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Thử thách hôm nay" }).click();
  await expect(page.locator("#dailyInfo")).toContainText("5 ván với 5 máy");
  await page.getByRole("button", { name: "Vào thử thách" }).click();
  await page.locator("#bSpeed").click();
  await page.locator("#bSpeed").click();
  for (let round = 1; round <= DAILY.rounds; round++) {
    await expect(page.locator("#round")).toHaveText(`${round}/${DAILY.rounds}`);
    await expect(page.locator("#over")).toBeVisible({ timeout: 45_000 });
    if (round < DAILY.rounds) await page.locator("#bNext").click();
  }
  // Nothing to press while the run is on its way: sending it twice would cost two attempts.
  await expect(page.locator("#overSub")).toContainText("Đang");
  await expect(page.locator("#bNext")).toBeDisabled();
  answer();
  await expect(page.locator("#overSub")).toContainText("Còn 9 lượt nộp");
  expect(sent).toBe(1);
  await page.getByRole("button", { name: "Bảng xếp hạng" }).click();
  await expect(page.locator("#dailyBoard .me")).toContainText("/5 ván");
  const { scrollWidth, clientWidth } = await page.evaluate(() => document.documentElement);
  expect(scrollWidth).toBe(clientWidth);
  await info.attach("board", { body: await page.screenshot(), contentType: "image/png" });
});
