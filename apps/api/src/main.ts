import { PrismaPg } from "@prisma/adapter-pg";
import { createApi } from "./app.ts";
import { readConfig } from "./config.ts";
import { Database } from "./database.ts";
import { googleVerifier } from "./google.ts";

const config = readConfig(process.env);
const app = await createApi({
  config,
  database: new Database({ adapter: new PrismaPg({ connectionString: config.databaseUrl }) }),
  verifyGoogle: googleVerifier(config.googleClientId),
});
await app.listen(config.port);
console.log(`account service on :${config.port} · Google ${config.googleClientId ? "on" : "off"}`);
