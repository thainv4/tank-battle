import { createRemoteJWKSet, jwtVerify } from "jose";

/** The Google account behind an ID token, or null when the token is not valid for us. */
export type VerifyGoogle = (idToken: string) => Promise<{ sub: string; name: string } | null>;

const KEYS = new URL("https://www.googleapis.com/oauth2/v3/certs");
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

/** Check ID tokens against Google's published keys. */
export function googleVerifier(clientId: string): VerifyGoogle {
  if (!clientId) return () => Promise.resolve(null);
  const keys = createRemoteJWKSet(KEYS);
  return async (idToken) => {
    try {
      const { payload } = await jwtVerify(idToken, keys, { issuer: ISSUERS, audience: clientId });
      const { sub, given_name: given, name } = payload;
      if (!sub) return null;
      return { sub, name: [given, name].find((n) => typeof n === "string") ?? "" };
    } catch {
      return null;
    }
  };
}
