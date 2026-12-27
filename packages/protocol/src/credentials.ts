const USERNAME = /^[a-z0-9_]{3,20}$/;

/** What an account is signed in with: always lower case, so that nobody has to remember the case. */
export function parseUsername(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim().toLowerCase();
  return USERNAME.test(name) ? name : null;
}

/** Lengths of a password. The upper one only keeps the work of hashing it small. */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
