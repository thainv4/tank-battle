import { expect, test, type Page } from "@playwright/test";
import manifest from "../package.json" with { type: "json" };

interface DebugTank {
  id: string;
  color: string;
  moving: boolean;
  aiming: boolean;
  cooldown: number;
  x: number;
  y: number;
  a: number;
  lives: number;
}
interface DebugSession {
  phase: string;
  paused: boolean;
  state: { time: number; tanks: DebugTank[] };
}
declare global {
  interface Window {
    tankDebug: () => DebugSession | null;
    shotSeen?: boolean;
  }
}

/** Choose something for the match: a format is on the page, all the rest behind a button. */
const pick = async (page: Page, name: string) => {
  const format = page.locator("#formats").getByRole("button", { name, exact: true });
  if (await format.count()) {
    await format.click();
    return;
  }
  await page.locator("#bCustom").click();
  await page.locator("#opts").getByRole("button", { name, exact: true }).click();
  await page.locator("#custom").getByRole("button", { name: "Xong" }).click();
};
const waitForPlay = (page: Page) =>
  page.waitForFunction(() => window.tankDebug()?.phase === "play");
const position = (page: Page) =>
  page.evaluate(() => {
    const t = window.tankDebug()?.state.tanks[0];
    return t ? [t.x, t.y] : [];
  });
const travelled = (a: number[], b: number[]) =>
  Math.hypot((b[0] ?? 0) - (a[0] ?? 0), (b[1] ?? 0) - (a[1] ?? 0));

let errors: string[];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto("/?debug&seed=5");
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

test("a round finishes even if nobody drives, and the button starts the next", async ({ page }) => {
  test.setTimeout(120_000);
  await expect(page.locator("#opts").getByText("Xem AI đấu")).toHaveCount(0);
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await page.locator("#bSpeed").click();
  await page.locator("#bSpeed").click();
  await expect(page.locator("#over")).toBeVisible({ timeout: 90_000 });
  await expect(page.locator("#overTitle")).toHaveText(/thắng!|hòa!|Hòa/);
  await page.getByRole("button", { name: "Ván tiếp theo" }).click();
  await expect(page.locator("#round")).toHaveText("2");
});

test("once the player is out, the rest can be skipped, and the result shows everybody", async ({
  page,
}) => {
  await page.goto("/?debug&seed=56"); // idle hands do not last long in this one, but the bots do
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  const skip = page.getByRole("button", { name: "Bỏ qua" });
  await expect(skip).toBeHidden();
  await skip.click({ timeout: 40_000 });
  await expect(page.locator("#over")).toBeVisible();
  await expect(skip).toBeHidden();
  await expect(page.locator("#overRows li")).toHaveCount(7);
  await expect(page.locator("#overRows .me")).toContainText("Bạn");
  // The verdict and the way on are in sight, however small the screen.
  for (const id of ["overTitle", "bNext", "bMenu"])
    await expect(page.locator(`#${id}`), id).toBeInViewport({ ratio: 1 });
  const d = await page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    return scrollWidth - clientWidth;
  });
  expect(d).toBe(0);
  await page.locator("#bNext").click();
  await expect(page.locator("#round")).toHaveText("2");
});

test("driving: holding the move control for a second moves the tank", async ({
  page,
  isMobile,
}) => {
  await pick(page, "1 người");
  await pick(page, "1");
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await waitForPlay(page);
  const before = await position(page);
  if (isMobile) {
    const box = await page.locator("#moveBtn").boundingBox();
    if (!box) throw new Error("no move button");
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(1000);
    await page.mouse.up();
  } else {
    await page.keyboard.down("KeyW");
    await page.waitForTimeout(1000);
    await page.keyboard.up("KeyW");
  }
  expect(travelled(before, await position(page))).toBeGreaterThan(5);
});

test("pause stops the clock and resume continues it", async ({ page }) => {
  await pick(page, "1 người");
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await waitForPlay(page);
  await page.keyboard.press("KeyP");
  await expect(page.locator("#pause")).toBeVisible();
  await expect(page.locator("#pause .version")).toHaveText(`v${manifest.version}`);
  const time = await page.locator("#time").textContent();
  await page.waitForTimeout(400);
  await expect(page.locator("#time")).toHaveText(time ?? "");
  await page.getByRole("button", { name: "Tiếp tục" }).click();
  await expect(page.locator("#time")).not.toHaveText(time ?? "");
});

test("settings open from the pause screen, and Escape closes nothing but them", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await waitForPlay(page);
  await page.keyboard.press("KeyP");
  await page.locator("#bSettings2").click();
  const dialog = page.locator("#settings");
  await expect(dialog).toBeVisible();
  await dialog
    .getByRole("group", { name: "Chuyển động" })
    .getByRole("button", { name: "Ít" })
    .click();
  await expect(page.locator("html")).toHaveAttribute("data-calm");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.locator("#pause")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#pause")).toBeHidden();
});

test("large buttons on the other side do not cover the arena", async ({ page, isMobile }) => {
  test.skip(!isMobile, "needs touch buttons");
  const set = (group: string, name: string) =>
    page.getByRole("group", { name: group }).getByRole("button", { name }).click();
  await page.locator("#bSettings").click();
  await set("Cỡ nút bấm", "To");
  await set("Nút Đi ở bên", "Phải");
  await page.getByRole("button", { name: "Xong" }).click();
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await waitForPlay(page);
  const layout = await page.evaluate(() => {
    const rect = (id: string) =>
      document.getElementById(id)?.getBoundingClientRect() ?? new DOMRect();
    const [arena, move, fire] = [rect("arena"), rect("moveBtn"), rect("fire")];
    const covers = (r: DOMRect) =>
      r.left < arena.right && r.right > arena.left && r.top < arena.bottom && r.bottom > arena.top;
    const d = document.documentElement;
    return {
      covered: covers(move) || covers(fire),
      swapped: move.left > fire.right,
      scroll: [d.scrollWidth - d.clientWidth, d.scrollHeight - d.clientHeight],
    };
  });
  expect(layout).toEqual({ covered: false, swapped: true, scroll: [0, 0] });
});

test("two players drive independently from one keyboard", async ({ page, isMobile }) => {
  test.skip(isMobile, "needs a keyboard");
  await pick(page, "2 người");
  await pick(page, "0");
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await waitForPlay(page);
  // Not the bullet: next to a wall it can come and go within a single frame of a slow machine.
  await page.evaluate(() => {
    const look = () => {
      if ((window.tankDebug()?.state.tanks[0]?.cooldown ?? 0) > 0) window.shotSeen = true;
      else requestAnimationFrame(look);
    };
    look();
  });
  await page.keyboard.press("KeyF");
  await page.waitForFunction(() => window.shotSeen);
  await expect(page.locator("#ctrl")).toBeHidden();
});

test("the arena stands on upright phones, and the stick still points where the tank goes", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "needs a stick");
  await pick(page, "Lái tự do");
  await pick(page, "1"); // without any the round is over at once
  await pick(page, "Dễ");
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await waitForPlay(page);
  /** Push to the right until the gun points at `angle`, which is how the game counts it. */
  const pushRight = async (angle: number) => {
    const box = await page.locator("#joy").boundingBox();
    if (!box) throw new Error("no stick");
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + box.width / 2, y, { steps: 3 });
    await page.waitForFunction((to) => {
      const a = window.tankDebug()?.state.tanks[0]?.a ?? NaN;
      return Math.cos(a - to) > 0.99;
    }, angle);
    await page.mouse.up();
  };
  const stands = () =>
    page.evaluate(() => {
      const r = document.getElementById("arena")?.getBoundingClientRect() ?? new DOMRect();
      return r.height > r.width;
    });
  expect(await stands()).toBe(true);
  await pushRight(Math.PI / 2);
  await page.setViewportSize({ width: 844, height: 390 });
  expect(await stands()).toBe(false);
  await pushRight(0);
});

test("everything to start a match with is in sight without scrolling", async ({ page }) => {
  for (const id of ["bStart", "bOnline", "bCustom", "bSettings", "bHelp"])
    await expect(page.locator(`#${id}`), id).toBeInViewport({ ratio: 1 });
  const { scrollWidth, clientWidth } = await page.evaluate(() => document.documentElement);
  expect(scrollWidth).toBe(clientWidth);
  await page.locator("#bHelp").click();
  await expect(page.locator("#help")).toContainText("Tường gạch");
});

test("a map is chosen by its picture, and what was stored before there was a choice still counts", async ({
  page,
}) => {
  await page.evaluate(() => {
    localStorage.setItem("tank.settings.v1", '{"map":"open","bots":3,"format":"teams"}');
  });
  await page.reload();
  const maps = page.getByRole("group", { name: "Map" }).getByRole("button");
  await expect(maps).toHaveCount(5);
  await expect(maps.locator("img")).toHaveCount(5);
  await expect(maps.first()).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#summary")).toContainText("Thoáng");
  const accent = () =>
    page.evaluate(() => document.documentElement.style.getPropertyValue("--accent"));
  const before = await accent();
  await page.getByRole("button", { name: "Hẻm núi đỏ" }).click();
  await expect(page.locator("#mapName")).toHaveText("Hẻm núi đỏ");
  expect(await accent()).not.toBe(before);
  await page.reload();
  const chosen = page.getByRole("button", { name: "Hẻm núi đỏ" });
  await expect(chosen).toHaveAttribute("aria-pressed", "true");
  await expect(chosen).toBeInViewport({ ratio: 0.9 });
  await expect(page.locator("#summary")).toContainText("Thoáng");
});

test("bots fight behind the menu, unless less movement is wanted", async ({ page }) => {
  // The page says nothing about them to scripts, so look at the picture.
  const picture = () =>
    page.evaluate(() => (document.getElementById("cv") as HTMLCanvasElement).toDataURL());
  const moves = async () => {
    const before = await picture();
    await page.waitForTimeout(500);
    return (await picture()) !== before;
  };
  expect(await page.evaluate(() => window.tankDebug())).toBeNull();
  // The map behind them is still being painted when the page opens.
  await expect.poll(moves, { timeout: 15_000 }).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(100);
  expect(await moves()).toBe(false);
});

test("another page keeps the picture of the menu instead of painting a new one", async ({
  page,
}) => {
  const canvas = page.locator("#cv");
  await expect(canvas).not.toHaveClass(/waiting/);
  await page.evaluate(() => {
    const cv = document.getElementById("cv") as HTMLCanvasElement;
    // Any change of its size clears a canvas and means that the map is painted again.
    new MutationObserver(() => (cv.dataset.changed = "yes")).observe(cv, {
      attributeFilter: ["width", "height", "class"],
    });
  });
  await page.locator("#bOnline").click();
  await expect(page.locator("#online")).toBeVisible();
  await page.waitForTimeout(300);
  await page.locator("#bOnlineBack").click();
  await expect(page.locator("#menu")).toBeVisible();
  await page.waitForTimeout(300);
  expect(await canvas.getAttribute("data-changed")).toBeNull();
});

test("the countdown only goes on once the arena can be seen", async ({ page }) => {
  await page.locator("#bStart").click();
  await expect(page.locator("#cv")).not.toHaveClass(/waiting/);
  expect(await page.evaluate(() => window.tankDebug()?.phase)).toBe("count");
  await waitForPlay(page);
});

test("the arrows and a swipe change the model", async ({ page }) => {
  const name = page.locator("#modelName");
  await page.locator("#bNextModel").click();
  await expect(name).toHaveText("Cua Nhỏ");
  await page.locator("#bPrevModel").click();
  await page.locator("#bPrevModel").click();
  await expect(name).toHaveText("Voi Chiến");
  const box = await page.locator("#heroPic").boundingBox();
  if (!box) throw new Error("no picture");
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 80, y, { steps: 4 });
  await page.mouse.up();
  await expect(name).toHaveText("Xe Thép");
});

test("the menu says which version this is", async ({ page }) => {
  await expect(page.locator("#menu .version")).toHaveText(`v${manifest.version}`);
});

test("the model chosen in the menu is driven, and still chosen after a reload", async ({
  page,
}) => {
  const models = page.getByRole("group", { name: "Mẫu xe" });
  await expect(models.getByRole("button", { name: "Xe Thép" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await models.getByRole("button", { name: "Mèo Con" }).click();
  await page.reload();
  await expect(models.getByRole("button", { name: "Mèo Con" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  const looks = await page.evaluate(
    () =>
      (
        window as unknown as { tankDebug: () => { looks: Record<string, { model: string }> } }
      ).tankDebug().looks,
  );
  expect(looks.p1?.model).toBe("cat");
});

test("both people choose a colour, and no two tanks have the same", async ({ page }) => {
  await pick(page, "2 người");
  await page.locator("#bColor").click();
  const first = page.getByRole("group", { name: "Màu xe của P1" });
  const second = page.getByRole("group", { name: "Màu xe của P2" });
  await expect(first.getByRole("button", { name: "Hồng, P2 đang dùng" })).toBeDisabled();
  await second.getByRole("button", { name: "Đỏ" }).click();
  await first.getByRole("button", { name: "Xanh dương" }).click();
  await expect(first.getByRole("button", { name: "Đỏ, P2 đang dùng" })).toBeDisabled();
  await expect(second.getByRole("button", { name: "Xanh dương, P1 đang dùng" })).toBeDisabled();
  await page.reload();
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  const colors = await page.evaluate(() => window.tankDebug()?.state.tanks.map((t) => t.color));
  expect(colors?.slice(0, 2)).toEqual(["#3f8cff", "#ff4d5e"]);
  expect(colors).toHaveLength(8);
  expect(new Set(colors).size).toBe(8);
});

test("settings survive a reload and nothing scrolls sideways", async ({ page }) => {
  await pick(page, "Lái tự do");
  await pick(page, "Khó");
  await page.reload();
  await page.locator("#bCustom").click();
  for (const name of ["Lái tự do", "Khó"])
    await expect(page.getByRole("button", { name, exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  await page.locator("#custom").getByRole("button", { name: "Xong" }).click();
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  const overflow = await page.evaluate(() => {
    const d = document.documentElement;
    return [d.scrollWidth - d.clientWidth, d.scrollHeight - d.clientHeight];
  });
  expect(overflow).toEqual([0, 0]);
});

test("survival: lives on screen, and the record is still there after a reload", async ({
  page,
}) => {
  const start = async () => {
    await page.getByRole("button", { name: "Bắt đầu" }).click();
    await waitForPlay(page);
  };
  await pick(page, "Sinh tồn");
  await expect(page.locator("#summary")).not.toContainText("AI");
  await start();
  await expect(page.locator(".chip.best")).toHaveText("Chưa có kỷ lục");
  await expect(page.locator(".chip.lives")).toHaveText("♥♥♥");
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("tank.survival.v1")))
    .toBeTruthy();
  await page.reload();
  await start();
  await expect(page.locator(".chip.best")).toHaveText("Kỷ lục: đợt 1");
});

test("capture the flag: the score is on screen, and the round ends with it", async ({ page }) => {
  test.setTimeout(150_000);
  await pick(page, "Cướp cờ 2v2");
  await page.locator("#bCustom").click();
  await expect(page.locator("#opts").getByText("Mật độ tường", { exact: true })).toBeVisible();
  await expect(page.locator("#opts").getByText("Thắng trước")).toBeHidden();
  await page.locator("#custom").getByRole("button", { name: "Xong" }).click();
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await expect(page.locator("#round")).toHaveText("0–0");
  await expect(page.locator(".chip")).toHaveCount(4);
  const { scrollWidth, clientWidth } = await page.evaluate(() => document.documentElement);
  expect(scrollWidth).toBe(clientWidth);
  await expect(page.locator("#bBack")).toBeInViewport({ ratio: 1 });
  await page.locator("#bSpeed").click();
  await page.locator("#bSpeed").click();
  await expect(page.locator("#over")).toBeVisible({ timeout: 120_000 });
  await expect(page.locator("#overSub")).toContainText("Tỉ số");
});

test("a whole round can be played with the thumbs", async ({ page, isMobile }) => {
  test.skip(!isMobile, "needs touch buttons");
  test.setTimeout(150_000);
  await pick(page, "1 người");
  await pick(page, "1");
  await pick(page, "Khó");
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await waitForPlay(page);
  await expect(page.locator("#vitals .hearts span:not(.gone)")).toHaveCount(3);
  // Every control is on screen, big enough and not covered by anything.
  const problems = await page.evaluate(() =>
    ["moveBtn", "fire", "bPause", "bBack"].flatMap((id) => {
      const el = document.getElementById(id);
      const r = el?.getBoundingClientRect();
      if (!el || !r) return [`${id} is missing`];
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
      const reach = (dx: number, dy: number) =>
        el.contains(document.elementFromPoint(x + dx, y + dy));
      const free = reach(0, 0) && reach(21, 0) && reach(-21, 0) && reach(0, 21) && reach(0, -21);
      return free ? [] : [`${id} is covered or smaller than 44px`];
    }),
  );
  expect(problems).toEqual([]);
  // The thumbs do not hide the arena, everything fits on the screen, and the arena is as wide as
  // the shape of the screen allows, or as high where it stands.
  const layout = await page.evaluate(() => {
    const rect = (id: string) => document.getElementById(id)?.getBoundingClientRect();
    const arena = rect("arena");
    const d = document.documentElement;
    const hidden = ["moveBtn", "fire"].filter((id) => {
      const r = rect(id);
      if (!r || !arena) return true;
      return (
        r.left < arena.right && r.right > arena.left && r.top < arena.bottom && r.bottom > arena.top
      );
    });
    const scroll = [d.scrollWidth - d.clientWidth, d.scrollHeight - d.clientHeight];
    const [w, h] = [(arena?.width ?? 0) / innerWidth, (arena?.height ?? 0) / innerHeight];
    return { hidden, scroll, share: innerWidth > innerHeight ? w : h };
  });
  expect(layout).toMatchObject({ hidden: [], scroll: [0, 0] });
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  expect(layout.share).toBeGreaterThan(width > height ? 0.64 : 0.65);
  const over = page.locator("#over");
  while (!(await over.isVisible())) {
    try {
      await page.locator("#fire").tap({ timeout: 10_000 });
      await page.locator("#moveBtn").tap({ timeout: 10_000 });
    } catch (error) {
      // The result covers the buttons, maybe in the middle of a tap.
      if (!(await over.isVisible())) throw error;
    }
  }
  await expect(page.locator("#overTitle")).not.toBeEmpty();
  await page.getByRole("button", { name: "Ván tiếp theo" }).tap();
  await expect(page.locator("#round")).toHaveText("2");
});

test("holding the fire button aims, letting go shoots", async ({ page, isMobile }) => {
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await waitForPlay(page);
  // The gun reloads only after a shot.
  const hasShot = () =>
    page.evaluate(() => (window.tankDebug()?.state.tanks[0]?.cooldown ?? 0) > 0);
  if (isMobile) {
    const box = await page.locator("#fire").boundingBox();
    if (!box) throw new Error("no fire button");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
  } else await page.keyboard.down("Space");
  await page.waitForFunction(() => window.tankDebug()?.state.tanks[0]?.aiming);
  await page.waitForTimeout(500);
  expect(await hasShot()).toBe(false);
  const shot = page.waitForFunction(() => (window.tankDebug()?.state.tanks[0]?.cooldown ?? 0) > 0);
  if (isMobile) await page.mouse.up();
  else await page.keyboard.up("Space");
  await shot;
});

test("quick taps and pinches do not zoom a match, and its buttons still work", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "touch screens only");
  await page.evaluate(() => {
    const w = window as Window & { tapsBlocked?: boolean[] };
    w.tapsBlocked = [];
    addEventListener("touchend", (e) => w.tapsBlocked?.push(e.defaultPrevented));
  });
  const tapsBlocked = () =>
    page.evaluate(() => (window as Window & { tapsBlocked?: boolean[] }).tapsBlocked);
  // Only Safari sends this one, so it is made by hand here.
  const pinchBlocked = () =>
    page.evaluate(
      () =>
        !document.body.dispatchEvent(
          new Event("gesturestart", { bubbles: true, cancelable: true }),
        ),
    );
  const touchAction = () =>
    page.evaluate(() => getComputedStyle(document.documentElement).touchAction);

  await page.locator("#summary").tap();
  expect(await tapsBlocked()).toEqual([false]);
  expect(await pinchBlocked()).toBe(false);
  expect(await touchAction()).toBe("auto");

  await page.getByRole("button", { name: "Bắt đầu" }).tap();
  await waitForPlay(page);
  await page.locator("#arena").tap();
  await page.locator("#fire").tap();
  await page.locator(".time").tap();
  expect((await tapsBlocked())?.slice(-3)).toEqual([true, true, true]);
  expect(await pinchBlocked()).toBe(true);
  expect(await touchAction()).toBe("none");

  await page.locator("#bPause").tap();
  await expect(page.locator("#pause")).toBeVisible();
  await page.locator("#bSettings2").tap();
  await expect(page.locator("#settings")).toBeVisible();
  await page.locator("#settings").getByRole("button", { name: "Xong" }).tap();
  await page.locator("#bResume").tap();
  await expect(page.locator("#pause")).toBeHidden();
});

test("a lost life does not make the page longer, which would paint the map again", async ({
  page,
}) => {
  await page.locator("#bStart").click();
  await waitForPlay(page);
  const [before, most] = await page.evaluate(async () => {
    const height = () => document.documentElement.scrollHeight;
    const own = window.tankDebug()?.state.tanks[0];
    const before = height();
    if (own) own.lives--;
    let most = 0;
    let seen = false;
    // As long as the lost heart moves.
    for (const end = performance.now() + 700; performance.now() < end;) {
      await new Promise(requestAnimationFrame);
      seen ||= document.querySelector(".hearts .lost") !== null;
      most = Math.max(most, height());
    }
    return [before, seen ? most : NaN];
  });
  expect(most).toBe(before);
});
