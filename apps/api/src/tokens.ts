import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { TOKEN_AUDIENCE, TOKEN_ISSUER, type AccessClaims } from "@tank/protocol";
import { jwtVerify, SignJWT } from "jose";

const ACCESS_LIFETIME = "15m";

/** Signs and checks access tokens. */
export class AccessTokens {
  private readonly key: Uint8Array;

  constructor(secret: string) {
    this.key = new TextEncoder().encode(secret);
  }

  sign({ sub, name, rating, look }: AccessClaims): Promise<string> {
    return new SignJWT({ name, rating, look })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(sub)
      .setIssuer(TOKEN_ISSUER)
      .setAudience(TOKEN_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(ACCESS_LIFETIME)
      .sign(this.key);
  }

  /** The user id a token was issued to, or null when it is not valid. */
  async verify(token: string): Promise<string | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: ["HS256"],
        issuer: TOKEN_ISSUER,
        audience: TOKEN_AUDIENCE,
      });
      return payload.sub ?? null;
    } catch {
      return null;
    }
  }
}

export function newRefreshToken(): string {
  return randomBytes(32).toString("base64url");
}

/** What the database knows of a refresh token. It is random enough to need no salt. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Compare secrets without telling by the time taken how much of them was right. */
export function sameSecret(a: string, b: string): boolean {
  return timingSafeEqual(Buffer.from(hashToken(a)), Buffer.from(hashToken(b)));
}
