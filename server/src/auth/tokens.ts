import { createHash, randomBytes, randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { db } from "../db.js";
import { env } from "../env.js";
import { HttpError } from "../errors.js";
import { Role } from "../generated/prisma/enums.js";

const ACCESS_TTL = "15m";
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const secret = new TextEncoder().encode(env.JWT_SECRET);
const claims = z.object({ sub: z.uuid(), role: z.enum(Role) });

export type AuthUser = { id: string; role: Role };

export function signAccessToken(user: AuthUser): Promise<string> {
  return new SignJWT({ role: user.role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(ACCESS_TTL)
    .sign(secret);
}

export async function verifyAccessToken(token: string): Promise<AuthUser> {
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] });
    const { sub, role } = claims.parse(payload);
    return { id: sub, role };
  } catch {
    throw new HttpError(401, "INVALID_TOKEN", "Access token is invalid or expired");
  }
}

// A fast hash is fine here: the token is 256 random bits, so unlike a
// password it cannot be guessed.
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function issueRefreshToken(
  userId: string,
  familyId: string = randomUUID(),
): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.refreshToken.create({
    data: {
      tokenHash: hashToken(token),
      familyId,
      userId,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    },
  });
  return token;
}

const revokeFamily = (familyId: string) =>
  db.refreshToken.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });

/**
 * Swaps a refresh token for a new one. Each token works once: seeing it a
 * second time means it was copied, so the whole login session is revoked.
 */
export async function rotateRefreshToken(token: string) {
  const invalid = new HttpError(401, "INVALID_REFRESH_TOKEN", "Please log in again");

  const current = await db.refreshToken.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!current || current.expiresAt <= new Date()) throw invalid;

  // Create the successor before claiming the current token, so a concurrent
  // reuse that revokes the family always sees and revokes it too.
  const next = await issueRefreshToken(current.userId, current.familyId);

  // One conditional UPDATE, so two simultaneous requests cannot both win.
  const claimed = await db.refreshToken.updateMany({
    where: { id: current.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (claimed.count === 0) {
    await revokeFamily(current.familyId);
    throw invalid;
  }

  return { user: current.user, refreshToken: next };
}

export async function revokeSession(token: string): Promise<void> {
  const current = await db.refreshToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (current) await revokeFamily(current.familyId);
}
