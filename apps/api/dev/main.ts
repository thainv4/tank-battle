import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import { createApi } from "../src/app.ts";
import { readConfig } from "../src/config.ts";
import { Database } from "../src/database.ts";
import { googleVerifier } from "../src/google.ts";
import { memoryDatabase } from "./memory-database.ts";

/**
 * The account service on a developer's machine; started from `apps/api`. Never for production.
 * With DATABASE_URL set (e.g. in `dev.local.env`) it brings that database up to date and uses it;
 * without, it keeps everything in this process and forgets it on exit.
 */
const databaseUrl = process.env.DATABASE_URL;
const config = readConfig({
  CORS_ORIGINS: "*",
  ACCOUNTS_PER_MINUTE: "1000",
  ...process.env,
  DATABASE_URL: databaseUrl || "in this process",
});

let database: Database;
if (databaseUrl) {
  execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], { stdio: "inherit" });
  database = new Database({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
} else {
  database = await memoryDatabase(pathToFileURL(`${process.cwd()}/prisma/migrations/`));
}

const app = await createApi({
  config,
  database,
  verifyGoogle: googleVerifier(config.googleClientId),
});
await app.listen(config.port);
const where = databaseUrl ? `database ${new URL(databaseUrl).host}` : "in-memory database";
console.log(`account service (${where}) on :${config.port}`);
