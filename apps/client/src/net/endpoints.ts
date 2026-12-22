const { VITE_SERVER_URL, VITE_API_URL, DEV } = import.meta.env;

/** In development the services run next to Vite; in production one host serves everything. */
const local = (port: number) => `http://${location.hostname}:${port}`;

export const SERVER_URL = VITE_SERVER_URL ?? (DEV ? local(2567) : `${location.origin}/ws`);
export const API_URL = VITE_API_URL ?? (DEV ? local(3000) : `${location.origin}/api`);
