import { createApp } from "./app.ts";
import { tokenVerifier } from "./auth.ts";
import { Background } from "./background.ts";
import { readConfig } from "./config.ts";
import { KeyedLimiter } from "./rate-limit.ts";
import { recordSaver } from "./records.ts";
import { resultReporter } from "./reporter.ts";

const config = readConfig(process.env);
const log = (message: string, error?: unknown) => {
  if (error === undefined) console.log(message);
  else console.error(message, error);
};

const server = createApp({
  maxRooms: config.maxRooms,
  background: new Background(log),
  trustProxy: config.trustProxy,
  joins: new KeyedLimiter(config.joinsPerMinute),
  roomsPerAddress: config.roomsPerAddress,
  verify: tokenVerifier(config.jwtSecret),
  saveRecord: recordSaver(config.recordDir, config.recordLimit, () => new Date()),
  report: resultReporter(config.apiUrl, config.serviceToken),
  log,
});
await server.listen(config.port);
log(
  `game server on :${config.port} · accounts ${config.jwtSecret ? "on" : "off"} · ` +
    `results ${config.apiUrl ? "reported" : "not reported"}`,
);
