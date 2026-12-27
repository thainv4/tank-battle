import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import type { MatchResult, NewSession, SignedIn } from "@tank/protocol";
import { API, SERVICE_TOKEN } from "./service-token.ts";

const back = (page: Page) => page.getByRole("button", { name: "Quay lại" });
const noSidewaysScroll = async (page: Page) => {
  const { scrollWidth, clientWidth } = await page.evaluate(() => document.documentElement);
  expect(scrollWidth).toBe(clientWidth);
};

async function report(request: APIRequestContext, winner: SignedIn, loser: SignedIn) {
  const player = ({ account }: SignedIn, place: number) => ({
    ...{ userId: account.id, botId: null, name: account.name, color: "#3f6fb0" },
    ...{ wins: 6 - place, kills: 3, place, left: false },
  });
  const bot = (place: number) => ({
    ...{ userId: null, botId: "sniper", name: "Xạ Thủ", color: "#d24b3e" },
    ...{ wins: 6 - place, kills: 1, place, left: false },
  });
  const data: MatchResult = {
    ...{ id: randomUUID(), control: "spin", map: "maze", target: 5, rounds: 9, rated: true },
    startedAt: new Date(Date.now() - 200_000).toISOString(),
    endedAt: new Date().toISOString(),
    players: [player(winner, 1), player(loser, 2), bot(3), bot(4), bot(5), bot(6)],
  };
  const headers = { authorization: `Bearer ${SERVICE_TOKEN}` };
  expect((await request.post(`${API}/internal/matches`, { data, headers })).status()).toBe(204);
}

/** Google's library, with a button that says yes at once. */
const FAKE_GOOGLE = `{
  let answer;
  const renderButton = (parent) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Google";
    button.onclick = () => answer({ credential: "from Google" });
    parent.append(button);
  };
  window.google = { accounts: { id: { initialize: (o) => (answer = o.callback), renderButton } } };
}`;
test.beforeEach(({ page }) =>
  page.route("https://accounts.google.com/**", (route) =>
    route.fulfill({ contentType: "text/javascript", body: FAKE_GOOGLE }),
  ),
);

/** Somebody with a username, who has never been on the page's device. */
async function member(request: APIRequestContext, password: string) {
  const username = `an_${randomUUID().slice(0, 8)}`;
  const guest = (await (
    await request.post(`${API}/auth/guest`, { data: { name: "An" } })
  ).json()) as NewSession;
  const registered = await request.post(`${API}/auth/register`, {
    data: { username, password },
    headers: { authorization: `Bearer ${guest.access}` },
  });
  expect(registered.status()).toBe(201);
  return { username, refresh: guest.refresh };
}

test("the menu and the profile lead to the privacy policy", async ({ page }, info) => {
  await page.goto("/");
  await page.locator("#menu .policy").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Chính sách quyền riêng tư");
  await noSidewaysScroll(page);
  await info.attach("privacy", { body: await page.screenshot(), contentType: "image/png" });
  await page.getByRole("link", { name: "Về game" }).click();
  await page.getByRole("button", { name: "Hồ sơ" }).click();
  await expect(page.locator("#accountCard .policy")).toBeVisible();
});

test("a guest's profile fills with matches and leads to the leaderboard", async ({
  page,
  request,
}, info) => {
  const name = `An ${info.project.name}`.slice(0, 16);
  await page.goto("/");
  await page.getByRole("button", { name: "Chơi online" }).click();
  await page.getByLabel("Tên của bạn").fill(name);
  // Entering a room opens the account under the typed name.
  await page.getByRole("button", { name: "Tạo phòng" }).click();
  await expect(page.locator("#players")).toContainText("★ 1000");
  await page.getByRole("button", { name: "Rời phòng" }).click();

  await page.getByRole("button", { name: "Hồ sơ của tôi" }).click();
  await expect(page.locator("#profileName")).toHaveText(name);
  await expect(page.locator("#historyEmpty")).toBeVisible();
  await expect(page.locator("#accountInfo")).toContainText("tài khoản khách");
  await noSidewaysScroll(page);

  const refresh = await page.evaluate(() => localStorage.getItem("tank.device.v1"));
  const refreshed = await request.post(`${API}/auth/refresh`, { data: { refresh } });
  const me = (await refreshed.json()) as SignedIn;
  const opened = await request.post(`${API}/auth/guest`, { data: { name: "Lan" } });
  const other = (await opened.json()) as NewSession;
  await report(request, other, me);
  for (let i = 0; i < 21; i++) await report(request, me, other);

  await back(page).click();
  await page.getByRole("button", { name: "Hồ sơ của tôi" }).click();
  await expect(page.locator("#stats")).toContainText("95%");
  await expect(page.locator("#history li")).toHaveCount(20);
  await expect(page.locator("#achievements .done")).toContainText([
    "hạ 10 xe",
    "hạ 50 xe",
    "Trận thắng đầu tiên",
    "thắng 10 trận",
    "chơi 20 trận",
  ]);
  await expect(page.locator("#history li").first()).toContainText("Thắng trận");
  await noSidewaysScroll(page);
  const wear = page.locator("#looks");
  await expect(wear.getByRole("button", { name: /Vương miện/ })).toBeDisabled();
  await wear.getByRole("button", { name: "Sọc" }).click();
  await expect(wear.getByRole("button", { name: "Sọc" })).toHaveAttribute("aria-pressed", "true");
  await info.attach("profile", { body: await page.screenshot(), contentType: "image/png" });
  await page.getByRole("button", { name: "Xem thêm" }).click();
  await expect(page.locator("#history li")).toHaveCount(22);
  await expect(page.locator("#history li").last()).toContainText("Hạng 2/6");
  await expect(page.getByRole("button", { name: "Xem thêm" })).toBeHidden();

  await back(page).click();
  await page.getByRole("button", { name: "Bảng xếp hạng" }).click();
  const mine = page.locator("#board .me");
  await expect(mine).toContainText(name);
  await expect(mine).toContainText("Thắng 21/22 trận");
  await noSidewaysScroll(page);
  await info.attach("board", { body: await page.screenshot(), contentType: "image/png" });
  await mine.click();
  await expect(page.locator("#profileName")).toHaveText(name);
  await back(page).click();
  await expect(page.locator("#board .me")).toBeVisible();
});

test("one registers, signs out and signs in again", async ({ page }, info) => {
  const username = `an_${randomUUID().slice(0, 8)}`;
  const profile = async () => {
    await page.getByRole("button", { name: "Hồ sơ" }).click();
    await expect(page.locator("#profileName")).not.toBeEmpty();
  };
  const dialog = page.getByRole("dialog");
  const note = dialog.getByRole("alert");
  await page.goto("/");
  await profile();
  const name = await page.locator("#profileName").innerText();

  await page.getByRole("button", { name: "Đăng ký" }).click();
  await dialog.getByLabel("Tên đăng nhập").fill("Thái");
  await dialog.getByLabel("Mật khẩu", { exact: true }).fill("mat khau 1");
  await dialog.getByLabel("Nhập lại mật khẩu").fill("mat khau 2");
  await dialog.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(note).toContainText("chữ không dấu");
  await dialog.getByLabel("Tên đăng nhập").fill(username.toUpperCase());
  await dialog.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(note).toContainText("chưa giống nhau");
  await noSidewaysScroll(page);
  await info.attach("register", { body: await page.screenshot(), contentType: "image/png" });
  await dialog.getByLabel("Nhập lại mật khẩu").fill("mat khau 1");
  await dialog.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page.locator("#accountInfo")).toContainText(username);
  await expect(page.locator("#profileName")).toHaveText(name);
  await info.attach("account", { body: await page.screenshot(), contentType: "image/png" });

  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page.locator("#menu")).toBeVisible();
  await profile();
  await expect(page.locator("#accountInfo")).toContainText("tài khoản khách");

  // The name is taken now, and the way to the other form is right there.
  await page.getByRole("button", { name: "Đăng ký" }).click();
  await dialog.getByLabel("Tên đăng nhập").fill(username);
  await dialog.getByLabel("Mật khẩu", { exact: true }).fill("mat khau 3");
  await dialog.getByLabel("Nhập lại mật khẩu").fill("mat khau 3");
  await page.keyboard.press("Enter");
  await expect(note).toContainText("đã có người dùng");
  await dialog.getByRole("button", { name: "Đã có tài khoản?" }).click();
  await dialog.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(note).toContainText("Sai tên đăng nhập hoặc mật khẩu");
  await info.attach("login", { body: await page.screenshot(), contentType: "image/png" });
  await dialog.getByLabel("Mật khẩu", { exact: true }).fill("mat khau 1");
  await page.keyboard.press("Enter");
  await expect(page.locator("#accountInfo")).toContainText(username);
  await expect(page.locator("#profileName")).toHaveText(name);
});

test("one changes the password, and other devices have to sign in again", async ({
  page,
  request,
}, info) => {
  const { username, refresh } = await member(request, "mat khau 1");
  const login = async (password: string) =>
    (await request.post(`${API}/auth/login`, { data: { username, password } })).status();
  const dialog = page.getByRole("dialog");
  const note = dialog.getByRole("alert");
  await page.goto("/");
  await page.getByRole("button", { name: "Hồ sơ" }).click();
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await dialog.getByLabel("Tên đăng nhập").fill(username);
  await dialog.getByLabel("Mật khẩu", { exact: true }).fill("mat khau 1");
  await page.keyboard.press("Enter");

  await page.getByRole("button", { name: "Đổi mật khẩu" }).click();
  // Google is not linked, so it cannot help here.
  await expect(dialog.getByRole("button", { name: "Quên mật khẩu?" })).toBeHidden();
  await dialog.getByLabel("Mật khẩu hiện tại").fill("mat khau sai");
  await dialog.getByLabel("Mật khẩu mới").fill("mat khau 2");
  await dialog.getByLabel("Nhập lại mật khẩu").fill("mat khau 2");
  await page.keyboard.press("Enter");
  await expect(note).toContainText("Mật khẩu hiện tại chưa đúng");
  await noSidewaysScroll(page);
  await info.attach("change", { body: await page.screenshot(), contentType: "image/png" });
  await dialog.getByLabel("Mật khẩu hiện tại").fill("mat khau 1");
  await page.keyboard.press("Enter");
  await expect(page.locator("#profileNote")).toHaveText("Đã đổi mật khẩu.");
  await expect(page.locator("#accountInfo")).toContainText(username);
  await info.attach("changed", { body: await page.screenshot(), contentType: "image/png" });

  expect([await login("mat khau 1"), await login("mat khau 2")]).toEqual([401, 201]);
  const other = await request.post(`${API}/auth/refresh`, { data: { refresh } });
  expect(other.status()).toBe(401);
  await page.reload();
  await page.getByRole("button", { name: "Hồ sơ" }).click();
  await expect(page.locator("#accountInfo")).toContainText(username);
});

test("who forgot the password sets a new one with Google", async ({ page, request }, info) => {
  const { username } = await member(request, "mat khau 1");
  const login = (password: string) =>
    request.post(`${API}/auth/login`, { data: { username, password } });
  const headers = { "access-control-allow-origin": "*" };
  // The service cannot check a made-up Google account, so this part of it is played here.
  let known = false;
  await page.route(`${API}/auth/google`, async (route) => {
    if (known) await route.fulfill({ response: await login("mat khau 1"), headers });
    else await route.fulfill({ status: 404, json: {}, headers });
  });
  await page.route(`${API}/auth/reset`, async (route) => {
    const sent = route.request().postDataJSON() as { credential: string; password: string };
    expect(sent.credential).toBe("from Google");
    const { access } = (await (await login("mat khau 1")).json()) as NewSession;
    const response = await request.put(`${API}/me/password`, {
      data: { current: "mat khau 1", password: sent.password },
      headers: { authorization: `Bearer ${access}` },
    });
    await route.fulfill({ response, headers });
  });

  const dialog = page.getByRole("dialog");
  const google = dialog.getByRole("button", { name: "Google" });
  await page.goto("/");
  await page.getByRole("button", { name: "Hồ sơ" }).click();
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await info.attach("login", { body: await page.screenshot(), contentType: "image/png" });
  await dialog.getByRole("button", { name: "Quên mật khẩu?" }).click();
  await dialog.getByRole("button", { name: "Quay lại" }).click();
  await expect(dialog.getByLabel("Tên đăng nhập")).toBeVisible();
  await dialog.getByRole("button", { name: "Quên mật khẩu?" }).click();
  await google.click();
  await expect(dialog.getByRole("alert")).toContainText("chưa liên kết");
  await noSidewaysScroll(page);
  await info.attach("forgot", { body: await page.screenshot(), contentType: "image/png" });
  known = true;
  await google.click();

  await expect(dialog).toContainText(`Tên đăng nhập của bạn: ${username}`);
  await dialog.getByLabel("Mật khẩu mới").fill("mat khau 2");
  await dialog.getByLabel("Nhập lại mật khẩu").fill("mat khau 2");
  await info.attach("reset", { body: await page.screenshot(), contentType: "image/png" });
  await page.keyboard.press("Enter");
  await expect(page.locator("#profileNote")).toHaveText("Đã đặt mật khẩu mới.");
  await expect(page.locator("#accountInfo")).toContainText(username);
  expect((await login("mat khau 1")).status()).toBe(401);
  expect((await login("mat khau 2")).status()).toBe(201);
});

test("the profile opened from the menu leads back there", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Hồ sơ" }).click();
  await expect(page.locator("#profileName")).not.toBeEmpty();
  await back(page).click();
  await expect(page.locator("#menu")).toBeVisible();
  await page.getByRole("button", { name: "Chơi online" }).click();
  await page.getByRole("button", { name: "Hồ sơ của tôi" }).click();
  await back(page).click();
  await expect(page.locator("#online")).toBeVisible();
});

test("without the account service one can still play online", async ({ page }) => {
  await page.route(`${API}/**`, (route) => route.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Chơi online" }).click();
  await page.getByRole("button", { name: "Bảng xếp hạng" }).click();
  await expect(page.locator("#rankingNote")).toContainText("Không kết nối được");
  await back(page).click();
  await page.getByLabel("Tên của bạn").fill("Ẩn Danh");
  await page.getByRole("button", { name: "Tạo phòng" }).click();
  await expect(page.locator("#players")).toContainText("Ẩn Danh");
  await expect(page.locator("#players")).not.toContainText("★");
});
