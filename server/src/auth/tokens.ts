import { createHash, randomBytes, randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { type Tx, db, lockUser } from "../db.js";
import { env } from "../env.js";
import { HttpError } from "../errors.js";
import { Role } from "../generated/prisma/enums.js";

const ACCESS_TTL = "15m";
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const REUSE_GRACE_MS = 30_000;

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
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export const createToken = () => randomBytes(32).toString("base64url");

export async function issueRefreshToken(
  userId: string,
  familyId: string = randomUUID(),
  tx: Tx = db,
): Promise<string> {
  const token = createToken();
  await tx.refreshToken.create({
    data: {
      tokenHash: hashToken(token),
      familyId,
      userId,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    },
  });
  return token;
}

// Clearing rotatedAt also ends the grace period, so nothing works afterwards.
const revokeFamily = (tx: Tx, familyId: string) =>
  tx.refreshToken.updateMany({
    where: { familyId },
    data: { revokedAt: new Date(), rotatedAt: null },
  });

/**
 * Swaps a refresh token for a new one. A replaced token keeps working for a few
 * seconds, because the answer that carried its successor may have been lost to a
 * reload or a bad network. Seeing it later means it was copied, so the whole
 * login session is revoked.
 */
export async function rotateRefreshToken(token: string) {
  const invalid = new HttpError(401, "INVALID_REFRESH_TOKEN", "Please log in again");
  const tokenHash = hashToken(token);

  const found = await db.refreshToken.findUnique({ where: { tokenHash } });
  if (!found) throw invalid;

  const session = await db.$transaction(async (tx) => {
    // A logout at the same moment comes fully before or fully after this.
    await lockUser(tx, found.userId);
    const current = await tx.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    const now = new Date();
    if (!current || current.expiresAt <= now) return null;

    if (!current.revokedAt) {
      await tx.refreshToken.update({
        where: { id: current.id },
        data: { revokedAt: now, rotatedAt: now },
      });
    } else if (!current.rotatedAt || now.getTime() - current.rotatedAt.getTime() > REUSE_GRACE_MS) {
      await revokeFamily(tx, current.familyId);
      return null;
    }
    return {
      user: current.user,
      refreshToken: await issueRefreshToken(current.userId, current.familyId, tx),
    };
  });

  // Thrown out here, because an error inside would undo the revocation.
  if (!session) throw invalid;
  return session;
}

export async function revokeSession(token: string): Promise<void> {
  const current = await db.refreshToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!current) return;
  await db.$transaction(async (tx) => {
    await lockUser(tx, current.userId);
    await revokeFamily(tx, current.familyId);
  });
}
