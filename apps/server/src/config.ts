export interface ServerConfig {
  port: number;
  /** Rooms this process hosts at the same time. */
  maxRooms: number;
  /** Matchmaking requests one address may make per minute. */
  joinsPerMinute: number;
  /** Private rooms one address may have open at the same time. */
  roomsPerAddress: number;
  /** Set when a reverse proxy in front always sets `X-Real-IP`. */
  trustProxy: boolean;
  /** Where match records go; empty = nowhere. The oldest ones make room for new ones. */
  recordDir: string;
  recordLimit: number;
  /** Shared with the account service; empty = everybody plays anonymously. */
  jwtSecret: string;
  /** Internal address of the account service; empty = results are not reported. */
  apiUrl: string;
  serviceToken: string;
}

const MIN_SECRET = 32;

/** Read the configuration from environment variables; throws on values that make no sense. */
export function readConfig(env: Readonly<Record<string, string | undefined>>): ServerConfig {
  const int = (name: string, fallback: number, min: number) => {
    const n = Number(env[name] ?? fallback);
    if (!Number.isInteger(n) || n < min) throw new Error(`${name} must be an integer >= ${min}`);
    return n;
  };
  const secret = (name: string) => {
    const value = env[name] ?? "";
    if (value && value.length < MIN_SECRET)
      throw new Error(`${name} must have at least ${MIN_SECRET} characters`);
    return value;
  };
  const config: ServerConfig = {
    port: int("PORT", 2567, 1),
    maxRooms: int("MAX_ROOMS", 100, 1),
    joinsPerMinute: int("JOINS_PER_MINUTE", 30, 1),
    roomsPerAddress: int("ROOMS_PER_ADDRESS", 5, 1),
    trustProxy: env.TRUST_PROXY === "1",
    recordDir: env.RECORD_DIR ?? "records",
    recordLimit: int("RECORD_LIMIT", 200, 1),
    jwtSecret: secret("JWT_SECRET"),
    apiUrl: env.API_INTERNAL_URL ?? "",
    serviceToken: secret("SERVICE_TOKEN"),
  };
  if (config.apiUrl && !config.serviceToken)
    throw new Error("API_INTERNAL_URL needs SERVICE_TOKEN as well");
  return config;
}
