import type { NextFunction, Request, Response } from "express";
import { type AuthUser, verifyAccessToken } from "../auth/tokens.js";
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
