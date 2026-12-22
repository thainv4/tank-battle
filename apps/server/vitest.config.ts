import { defineProject } from "vitest/config";

export default defineProject({
  // Room tests share one port, so files run one after the other.
  test: {
    name: "server",
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
    fileParallelism: false,
  },
});
