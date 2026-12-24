import { expect, test } from "@playwright/test";

declare global {
  interface Window {
    /** Loudest sample on its way to the speakers right now. */
    loudness: () => number;
  }
}

test("menu and game can be heard; the button and the settings silence them", async ({ page }) => {
  await page.addInitScript(() => {
    let meter: AnalyserNode | null = null;
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its own `this` below
    const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
      if (to instanceof AudioDestinationNode) {
        meter = new AnalyserNode(this.context, { fftSize: 32768 });
        connect.call(this, meter);
      }
      return connect.call(this, to);
    } as typeof AudioNode.prototype.connect;
    window.loudness = () => {
      const samples = new Float32Array(32768);
      meter?.getFloatTimeDomainData(samples);
      return samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
    };
  });
  const heard = () => page.evaluate(() => window.loudness());
  const loud = () => expect.poll(heard, { timeout: 10_000 }).toBeGreaterThan(0.02);
  const silent = () => expect.poll(heard, { timeout: 10_000 }).toBeLessThan(0.001);
  const volume = async (group: string, level: string) => {
    await page.locator("#bSettings").click();
    await page.getByRole("group", { name: group }).getByRole("button", { name: level }).click();
    await page.getByRole("button", { name: "Xong" }).click();
  };

  await page.goto("/");
  expect(await heard()).toBe(0);
  await volume("Nhạc nền", "To");
  await loud();
  await volume("Nhạc nền", "Không");
  await silent();

  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await loud();
  await page.locator("#bSnd").click();
  await silent();
  await page.locator("#bSnd").click();
  await loud();

  // The settings show what the mute button did, and choosing the old level again undoes it.
  await page.locator("#bBack").click();
  await volume("Nhạc nền", "To");
  await page.getByRole("button", { name: "Bắt đầu" }).click();
  await page.locator("#bSnd").click();
  await page.locator("#bBack").click();
  await page.reload();
  const pressed = page.locator('#deviceOpts .grp:nth-child(-n+2) [aria-pressed="true"]');
  await expect(pressed).toHaveText(["Không", "Không"]);
  await volume("Nhạc nền", "To");
  await expect(pressed).toHaveText(["To", "To"]);
  await loud();
  await volume("Nhạc nền", "Không");

  await page.reload();
  await page.locator("#bSettings").click();
  await expect(
    page.getByRole("group", { name: "Nhạc nền" }).getByRole("button", { name: "Không" }),
  ).toHaveAttribute("aria-pressed", "true");
});
