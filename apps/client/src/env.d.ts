/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Address of the game server, without a trailing slash. */
  readonly VITE_SERVER_URL?: string;
  /** Address of the account service, without a trailing slash. */
  readonly VITE_API_URL?: string;
  /** OAuth client id; without it there is no Google button. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}

/** Version of the game people see: `version` in package.json, filled in by vite.config.ts. */
declare const __APP_VERSION__: string;
