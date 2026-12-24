/**
 * Run by .githooks/pre-push with git's list of pushed refs on stdin. Compares what is pushed with
 * origin/main (what is live):
 * - the game version is raised and committed here, from the types of the commits;
 * - RULES_VERSION and PROTOCOL_VERSION only stop the push: whether a change breaks old records or
 *   old clients is for a person to say.
 */
import { execFileSync } from "node:child_process";
import console from "node:console";
import { readFileSync, writeFileSync } from "node:fs";
import process from "node:process";

const LIVE = "origin/main";
const MANIFEST = "apps/client/package.json";
const NUMBERS = [
  {
    name: "RULES_VERSION",
    file: "packages/core/src/data/version.ts",
    source: "packages/core/src",
    trailer: "Rules-Version",
    when: "the same seed and inputs now lead to another result",
  },
  {
    name: "PROTOCOL_VERSION",
    file: "packages/protocol/src/messages.ts",
    source: "packages/protocol/src",
    trailer: "Protocol-Version",
    when: "old clients and the new server no longer understand each other",
  },
];

const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

const gameVersion = (ref) => JSON.parse(git("show", `${ref}:${MANIFEST}`)).version;

function constant(ref, { name, file }) {
  const found = new RegExp(`${name} = (\\d+)`).exec(git("show", `${ref}:${file}`));
  if (!found) throw new Error(`${name} not found in ${file}`);
  return Number(found[1]);
}

function isOlder(a, b) {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  const at = x.findIndex((n, i) => n !== y[i]);
  return at >= 0 && x[at] < y[at];
}

/** The lowest version these commits may be released as, or null when players would see no change. */
function wantedVersion(live, messages) {
  const [major, minor, patch] = live.split(".").map(Number);
  const has = (pattern) => messages.some((m) => pattern.test(m));
  if (has(/^\w+(\([^)]*\))?!:|^BREAKING CHANGE:/m))
    return major > 0 ? `${major + 1}.0.0` : `0.${minor + 1}.0`;
  if (has(/^feat(\([^)]*\))?:/)) return `${major}.${minor + 1}.0`;
  if (has(/^(fix|perf)(\([^)]*\))?:/)) return `${major}.${minor}.${patch + 1}`;
  return null;
}

/** Returns what stops this commit from being pushed. */
function check(sha) {
  const base = git("merge-base", LIVE, sha);
  const log = (...paths) =>
    git("log", "--no-merges", "--format=%B%x00", `${base}..${sha}`, "--", ...paths)
      .split("\0")
      .map((m) => m.trim())
      .filter(Boolean);
  const problems = [];

  for (const number of NUMBERS) {
    const changed = git("diff", "--name-only", base, sha, "--", number.source)
      .split("\n")
      .filter((f) => f && !f.endsWith(".test.ts"));
    const live = constant(LIVE, number);
    if (changed.length === 0 || constant(sha, number) > live) continue;
    const unchanged = new RegExp(`^${number.trailer}: unchanged$`, "im");
    if (log(".").some((m) => unchanged.test(m))) continue;
    problems.push(
      `${number.name} is still ${live}, but these files changed:\n` +
        changed.map((f) => `    ${f}\n`).join("") +
        `  If ${number.when}, set it to ${live + 1} in ${number.file} and commit.\n` +
        `  If not, add this line at the end of a commit message: ${number.trailer}: unchanged`,
    );
  }

  const live = gameVersion(LIVE);
  const wanted = wantedVersion(live, log("apps", "packages"));
  if (wanted && isOlder(gameVersion(sha), wanted)) problems.push(raise(sha, wanted));
  return problems;
}

function raise(sha, version) {
  const byHand = `The game version must be at least ${version}: set it in ${MANIFEST} and commit.`;
  if (sha !== git("rev-parse", "HEAD") || git("status", "--porcelain", "--", MANIFEST))
    return byHand;
  const text = readFileSync(MANIFEST, "utf8");
  writeFileSync(MANIFEST, text.replace(/("version": ")[^"]+/, `$1${version}`));
  // Only this file: whatever else is staged or being edited stays as it is.
  git("commit", "-m", `chore(client): release ${version}`, "--", MANIFEST);
  return `The game version is now ${version}, in a new commit. Push again to include it.`;
}

/** Each line: local ref, local commit, remote ref, remote commit. Tags and deletions are left alone. */
const pushed = readFileSync(0, "utf8")
  .split("\n")
  .map((line) => line.split(" "))
  .filter(([, sha, remote]) => remote?.startsWith("refs/heads/") && !/^0+$/.test(sha))
  .map(([, sha]) => sha);

const problems = [...new Set(pushed)].flatMap(check);
for (const problem of problems) console.error(`\n[version] ${problem}`);
if (problems.length > 0) {
  console.error("\n[version] Nothing was pushed.\n");
  process.exitCode = 1;
}
