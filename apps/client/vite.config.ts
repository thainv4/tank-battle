import { defineConfig } from "vite";
import manifest from "./package.json" with { type: "json" };

export default defineConfig({
  base: "./",
  define: { __APP_VERSION__: JSON.stringify(manifest.version) },
  build: { target: "es2022" },
});
