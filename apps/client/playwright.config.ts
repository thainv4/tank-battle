import { defineConfig, devices } from "@playwright/test";
import { API, SERVICE_TOKEN } from "./e2e/service-token.ts";

const PORT = 4173;
const SERVER_PORT = 2570;
const SECRETS = { JWT_SECRET: "e2e-secret-".repeat(4), SERVICE_TOKEN };
const DETERMINISM = "determinism.spec.ts";
/** Playwright's Firefox does not start on every macOS, so it only takes part in CI. */
const ENGINES = [
  "Desktop Chrome",
  "Desktop Safari",
  ...(process.env.CI ? ["Desktop Firefox"] : []),
];
/** Chromium with a finger instead of a mouse; Safari itself has to be checked by hand. */
const tablet = { ...devices["Desktop Chrome"], hasTouch: true, isMobile: true };

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  fullyParallel: true,
  workers: 4,
  forbidOnly: !!process.env.CI,
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    // The game itself must come out the same in every engine, or matches cannot be replayed.
    ...ENGINES.map((device) => ({
      name: `core in ${device}`,
      testMatch: DETERMINISM,
      use: { ...devices[device] },
    })),
    {
      name: "desktop",
      testIgnore: DETERMINISM,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
    {
      name: "mobile",
      testIgnore: DETERMINISM,
      use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } },
    },
    // What Safari leaves of an iPhone's screen below its toolbars, upright and on its side.
    {
      name: "iphone-safari",
      testIgnore: DETERMINISM,
      use: { ...devices["Pixel 7"], viewport: { width: 390, height: 664 } },
    },
    {
      name: "iphone-landscape",
      testIgnore: DETERMINISM,
      use: { ...devices["Pixel 7"], viewport: { width: 750, height: 342 } },
    },
    {
      name: "ipad-portrait",
      testIgnore: DETERMINISM,
      use: { ...tablet, viewport: { width: 820, height: 1180 } },
    },
    {
      name: "ipad-landscape",
      testIgnore: DETERMINISM,
      use: { ...tablet, viewport: { width: 1180, height: 820 } },
    },
  ],
  webServer: [
    {
      command: `pnpm build --outDir dist-e2e --emptyOutDir && pnpm preview --outDir dist-e2e --port ${PORT} --strictPort`,
      env: {
        VITE_SERVER_URL: `http://localhost:${SERVER_PORT}`,
        VITE_API_URL: API,
      },
      port: PORT,
      reuseExistingServer: false,
    },
    {
      command: "pnpm --filter @tank/server start",
      // Every test comes from the same address.
      env: {
        ...SECRETS,
        PORT: String(SERVER_PORT),
        API_INTERNAL_URL: API,
        RECORD_DIR: "",
        JOINS_PER_MINUTE: "10000",
        ROOMS_PER_ADDRESS: "100",
      },
      port: SERVER_PORT,
      reuseExistingServer: false,
    },
    {
      command: "pnpm --filter @tank/api dev",
      // In memory, even where dev.local.env names a database: tests stay out of that one.
      env: { ...SECRETS, PORT: new URL(API).port, DATABASE_URL: "" },
      url: `${API}/health`,
      reuseExistingServer: false,
    },
  ],
});
