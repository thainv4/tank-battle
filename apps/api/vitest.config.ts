import { defineProject } from "vitest/config";

export default defineProject({
  test: { name: "api", include: ["src/**/*.test.ts", "test/**/*.test.ts"], testTimeout: 20_000 },
});
