import { expect, test, type Page } from "@playwright/test";

async function openOnline(page: Page, name: string): Promise<void> {
  await page.goto("/?debug");
  await page.getByRole("button", { name: "Chơi online" }).click();
  await page.getByLabel("Tên của bạn").fill(name);
}
const noSidewaysScroll = async (page: Page) => {
  const extra = await page.evaluate(() => {
    const d = document.documentElement;
    return d.scrollWidth - d.clientWidth;
  });
  expect(extra).toBe(0);
};

test("two friends meet by room code, play, and survive a reload", async ({ page, browser }) => {
  await openOnline(page, "Thái");
  await noSidewaysScroll(page);
  // Without bots the match is over as soon as the friend leaves.
  const fill = page.locator("#roomOpts").getByRole("group", { name: "Máy lấp chỗ trống" });
  await fill.getByRole("button", { name: "Tắt" }).click();
  await page.getByRole("button", { name: "Tạo phòng" }).click();
  await expect(page.locator("#roomCode")).toHaveText(/^[A-Z]{4}$/);
  const code = (await page.locator("#roomCode").textContent()) ?? "";

  const other = await (await browser.newContext()).newPage();
  await other.goto(`/?room=${code}`);
  await expect(other.getByLabel("Vào phòng của bạn bè bằng mã")).toHaveValue(code);
  await other.getByLabel("Tên của bạn").fill("Lan");
  await other.getByRole("button", { name: "Vào phòng" }).click();
  await expect(page.locator("#players")).toContainText("Lan");
  await expect(other.getByRole("button", { name: "Bắt đầu" })).toBeHidden();
  await noSidewaysScroll(page);

  // Both wanted gold: the first one has it.
  const colors = (p: Page) => p.locator("#lobbyColors");
  await expect(other.locator("#colorNote")).toContainText("đã có người chọn");
  // Above the players, where it is seen without scrolling.
  const top = async (id: string) => (await other.locator(id).boundingBox())?.y ?? 0;
  expect(await top("#colorNote")).toBeLessThan(await top("#players"));
  await expect(colors(other).getByRole("button", { name: "Vàng, Thái đang dùng" })).toBeDisabled();
  await colors(other).getByRole("button", { name: "Đỏ" }).click();
  await expect(other.locator("#colorNote")).toBeEmpty();
  await expect(colors(page).getByRole("button", { name: "Đỏ, Lan đang dùng" })).toBeDisabled();

  await page.getByRole("button", { name: "Bắt đầu" }).click();
  for (const p of [page, other]) {
    await expect(p.locator("#game")).toBeVisible();
    await expect(p.locator(".chip")).toHaveCount(2);
    await expect(p.locator(".chip.me")).toHaveCount(1);
    await expect(p.locator("#ping")).toHaveText(/\d+ ms/);
    await expect(p.locator("#bPause")).toBeHidden();
  }
  await expect(page.locator("#time")).not.toHaveText("00:00.0", { timeout: 8000 });

  // Like a reload, but the page has taken `debug` out of its address meanwhile.
  await other.goto("/?debug");
  await expect(other.locator("#game")).toBeVisible();
  await expect(other.locator(".chip.me").getByRole("img", { name: "Lan" })).toBeVisible();
  // The server says who is moving, so this only passes if it listens to the new page.
  await other.keyboard.down("KeyW");
  await other.waitForFunction(() =>
    window.tankDebug()?.state.tanks.some((t) => t.id === "p2" && t.moving),
  );
  await other.keyboard.up("KeyW");

  await other.getByRole("button", { name: "Về menu" }).first().click();
  await expect(other.locator("#online")).toBeVisible();
  // Not the message about it: a page that stands still for a moment leaves out old news.
  await expect(page.locator("#lobby")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("#players")).toContainText("Thái");
  await expect(page.locator("#players")).not.toContainText("Lan");
  await other.context().close();
});

test("two friends on one side play a whole match against two bots", async ({ page, browser }) => {
  test.setTimeout(150_000); // nobody drives: it may take until the arena is gone, or time is up
  await openOnline(page, "Thái");
  const form = page.locator("#roomOpts");
  await form.getByRole("button", { name: "Đồng đội 2v2" }).click();
  await expect(form.getByText("Số xe trong trận")).toBeHidden();
  await form.getByRole("button", { name: "1 ván" }).click();
  await page.getByRole("button", { name: "Tạo phòng" }).click();
  await expect(page.locator("#roomCode")).toHaveText(/^[A-Z]{4}$/);
  const code = (await page.locator("#roomCode").textContent()) ?? "";
  const other = await (await browser.newContext()).newPage();
  await other.goto(`/?room=${code}`);
  await other.getByLabel("Tên của bạn").fill("Lan");
  await other.getByRole("button", { name: "Vào phòng" }).click();
  await other.getByRole("button", { name: "Sang đội này" }).click();
  await expect(page.getByRole("button", { name: "Sang đội này" })).toHaveCount(1);
  await expect(page.locator("#players li")).toHaveText([
    "Đội Tam Giác",
    /Thái/,
    /Lan/,
    /Đội Vuông/,
    "Máy",
    "Máy",
  ]);
  await noSidewaysScroll(page);

  await page.getByRole("button", { name: "Bắt đầu" }).click();
  for (const p of [page, other]) {
    await expect(p.locator(".chip")).toHaveCount(4);
    await expect(p.getByAltText("Đội Tam Giác")).toHaveCount(2);
  }
  for (const p of [page, other])
    await expect(p.locator("#overTitle")).toHaveText(/^(Đội .+ vô địch!|Hòa.*|Hết giờ.*)$/, {
      timeout: 100_000,
    });
  await other.context().close();
});

test("two friends on one side play capture the flag to the end", async ({ page, browser }) => {
  test.setTimeout(480_000); // a round takes up to three minutes, twice that on a busy machine
  await openOnline(page, "Thái");
  const form = page.locator("#roomOpts");
  await form.getByRole("button", { name: "Cướp cờ 2v2" }).click();
  await expect(form.getByText("Thắng trước")).toBeHidden();
  await noSidewaysScroll(page);
  await page.getByRole("button", { name: "Tạo phòng" }).click();
  await expect(page.locator("#roomCode")).toHaveText(/^[A-Z]{4}$/);
  await expect(page.locator("#roomInfo")).toContainText("Cướp 3 cờ là thắng");
  const code = (await page.locator("#roomCode").textContent()) ?? "";
  const other = await (await browser.newContext()).newPage();
  await other.goto(`/?room=${code}`);
  await other.getByLabel("Tên của bạn").fill("Lan");
  await other.getByRole("button", { name: "Vào phòng" }).click();
  await other.getByRole("button", { name: "Sang đội này" }).click();
  // The host sees one such button before and after the move: only the list tells when it is done.
  await expect(page.locator("#players li")).toHaveText([
    "Đội Tam Giác",
    /Thái/,
    /Lan/,
    /Đội Vuông/,
    "Máy",
    "Máy",
  ]);
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  for (const p of [page, other]) {
    await expect(p.locator(".chip")).toHaveCount(4);
    await expect(p.locator("#round")).toHaveText("0–0");
  }
  // Nobody defends the flag of these two, so the bots nearly always win; a tie is a result, too.
  for (const p of [page, other]) {
    await expect(p.locator("#overTitle")).toHaveText(/^(Đội .+ thắng!|Hết giờ, hòa!)$/, {
      timeout: 400_000,
    });
    await expect(p.locator("#overSub")).toContainText("Tỉ số");
  }
  await other.context().close();
});

test("a wrong code is explained", async ({ page }) => {
  await openOnline(page, "");
  const code = page.getByLabel("Vào phòng của bạn bè bằng mã");
  await code.fill("12");
  await page.getByRole("button", { name: "Vào phòng" }).click();
  await expect(page.locator("#onlineNote")).toContainText("4 chữ cái");
  await code.fill("zzzz");
  await page.getByRole("button", { name: "Vào phòng" }).click();
  await expect(page.locator("#onlineNote")).toContainText("Không tìm thấy phòng");
});
