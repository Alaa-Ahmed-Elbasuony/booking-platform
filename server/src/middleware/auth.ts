import type { NextFunction, Request, Response } from "express";
import { type AuthUser, verifyAccessToken } from "../auth/tokens.js";
import { db } from "../db.js";
import { env } from "../env.js";
import { HttpError } from "../errors.js";
import type { Role } from "../generated/prisma/enums.js";

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/** Who are you? 401 when we cannot tell. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const [scheme, token] = req.headers.authorization?.split(" ") ?? [];
  if (scheme !== "Bearer" || !token) {
    throw new HttpError(401, "UNAUTHENTICATED", "Log in first");
  }
  req.user = await verifyAccessToken(token);
  next();
}

/** Are you allowed? 403 when we know you but the role is wrong. */
export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      throw new HttpError(403, "FORBIDDEN", "You are not allowed to do this");
    }
    next();
  };

/** A setting that tests can change. */
export const verification = { required: env.REQUIRE_VERIFIED_EMAIL };

/** Keeps accounts made with someone else's email from booking or listing courts. */
export async function requireVerifiedEmail(req: Request, _res: Response, next: NextFunction) {
  if (verification.required) {
    const user = await db.user.findUnique({ where: { id: req.user!.id } });
    if (!user?.emailVerifiedAt) {
      throw new HttpError(403, "EMAIL_NOT_VERIFIED", "Confirm your email first. We sent you a link");
    }
  }
  next();
}
