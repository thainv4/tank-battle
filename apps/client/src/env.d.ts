/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Address of the game server, without a trailing slash. */
  readonly VITE_SERVER_URL?: string;
  /** Address of the account service, without a trailing slash. */
  readonly VITE_API_URL?: string;
  /** OAuth client id; without it there is no Google button. */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}
