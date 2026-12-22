import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PrismaPGlite } from "pglite-prisma-adapter";
import { Database } from "../src/database.ts";

/**
 * A real PostgreSQL that lives inside this process, brought up to date with the project's own
 * migrations. For tests, and for working on the client without installing a database.
 * `directory`: keep the data there; by default it is gone with the process.
 */
export async function memoryDatabase(migrations: URL, directory?: string): Promise<Database> {
  const pg = new PGlite(directory);
  const done = await pg.query(`SELECT to_regclass('"User"') IS NOT NULL AS done`);
  if (!(done.rows[0] as { done: boolean }).done)
    for (const entry of readdirSync(migrations, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    ))
      if (entry.isDirectory())
        await pg.exec(readFileSync(new URL(`${entry.name}/migration.sql`, migrations), "utf8"));
  return new Database({ adapter: new PrismaPGlite(pg) });
}
