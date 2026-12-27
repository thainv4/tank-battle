export interface ApiConfig {
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  /** What the game server presents when it reports a match. */
  serviceToken: string;
  /** OAuth client id; empty = no signing in with Google. */
  googleClientId: string;
  /** How often one address may open, sign in to or link an account per minute, each. */
  accountsPerMinute: number;
  /** Pages on other hosts that may call us. */
  corsOrigins: string[];
  /** Set when a reverse proxy in front always sets `X-Forwarded-For`. */
  trustProxy: boolean;
}

const MIN_SECRET = 32;

/** Read the configuration from environment variables; throws when something is missing. */
export function readConfig(env: Readonly<Record<string, string | undefined>>): ApiConfig {
  const required = (name: string) => {
    const value = env[name];
    if (!value) throw new Error(`${name} is not set`);
    return value;
  };
  const secret = (name: string) => {
    const value = required(name);
    if (value.length < MIN_SECRET)
      throw new Error(`${name} must have at least ${MIN_SECRET} characters`);
    return value;
  };
  const count = (name: string, fallback: number) => {
    const n = Number(env[name] ?? fallback);
    if (!Number.isInteger(n) || n < 1) throw new Error(`${name} must be a positive integer`);
    return n;
  };
  return {
    port: count("PORT", 3000),
    databaseUrl: required("DATABASE_URL"),
    jwtSecret: secret("JWT_SECRET"),
    serviceToken: secret("SERVICE_TOKEN"),
    googleClientId: env.GOOGLE_CLIENT_ID ?? "",
    accountsPerMinute: count("ACCOUNTS_PER_MINUTE", 10),
    corsOrigins: (env.CORS_ORIGINS ?? "").split(",").filter(Boolean),
    trustProxy: env.TRUST_PROXY === "1",
  };
}
