// PostToolUse hook: format the file Claude just edited with Prettier (cross-platform, no jq needed).
import { execFileSync } from "node:child_process";

let raw = "";
process.stdin.on("data", (c) => (raw += c));
process.stdin.on("end", () => {
  try {
    const input = JSON.parse(raw);
    const file = input?.tool_input?.file_path;
    if (!file || !/\.(ts|tsx|js|mjs|json|css|html|md)$/.test(file)) return;
    execFileSync("npx", ["--no-install", "prettier", "--write", "--ignore-unknown", file], {
      stdio: "ignore",
      shell: process.platform === "win32",
    });
  } catch {
    // Formatting is best-effort; never block Claude.
  }
});
