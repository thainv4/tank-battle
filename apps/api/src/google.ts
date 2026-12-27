import { createRemoteJWKSet, jwtVerify } from "jose";

/** The id of the Google account behind an ID token, or null when the token is not valid for us. */
export type VerifyGoogle = (idToken: string) => Promise<string | null>;

const KEYS = new URL("https://www.googleapis.com/oauth2/v3/certs");
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

/** Check ID tokens against Google's published keys. */
export function googleVerifier(clientId: string): VerifyGoogle {
  if (!clientId) return () => Promise.resolve(null);
  const keys = createRemoteJWKSet(KEYS);
  return async (idToken) => {
    try {
      const { payload } = await jwtVerify(idToken, keys, { issuer: ISSUERS, audience: clientId });
      return payload.sub ?? null;
    } catch {
      return null;
    }
  };
}
