import { parseLook, TOKEN_AUDIENCE, TOKEN_ISSUER, type AccessClaims } from "@tank/protocol";
import { jwtVerify } from "jose";

/** Returns the claims of a valid access token, otherwise null. */
export type VerifyToken = (token: string) => Promise<AccessClaims | null>;

export function tokenVerifier(secret: string): VerifyToken {
  if (!secret) return () => Promise.resolve(null);
  const key = new TextEncoder().encode(secret);
  return async (token) => {
    try {
      const { payload } = await jwtVerify(token, key, {
        algorithms: ["HS256"],
        issuer: TOKEN_ISSUER,
        audience: TOKEN_AUDIENCE,
      });
      const { sub, name, rating, look } = payload;
      if (typeof sub !== "string" || typeof name !== "string" || typeof rating !== "number")
        return null;
      return { sub, name, rating, look: parseLook(look) };
    } catch {
      return null; // expired, forged or malformed
    }
  };
}
