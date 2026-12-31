import { type CookieOptions, type Response, Router } from "express";
import { rateLimit } from "express-rate-limit";
import { db } from "../db.js";
import { env } from "../env.js";
import { HttpError } from "../errors.js";
import type { User } from "../generated/prisma/client.js";
import { requireAuth } from "../middleware/auth.js";
import { login, loginSchema, register, registerSchema, toPublicUser } from "./service.js";
import {
  REFRESH_TTL_MS,
  issueRefreshToken,
  revokeSession,
  rotateRefreshToken,
  signAccessToken,
} from "./tokens.js";

const REFRESH_COOKIE = "refresh_token";

// httpOnly keeps the token away from JavaScript, so XSS cannot read it.
const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/api/auth",
};

async function sendSession(res: Response, status: number, user: User, refreshToken: string) {
  res.cookie(REFRESH_COOKIE, refreshToken, { ...cookieOptions, maxAge: REFRESH_TTL_MS });
  res.status(status).json({
    user: toPublicUser(user),
    accessToken: await signAccessToken(user),
  });
}

export function authRoutes({ loginLimit }: { loginLimit: number }) {
  const router = Router();

  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: loginLimit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: () => {
      throw new HttpError(429, "TOO_MANY_REQUESTS", "Too many attempts, try again later");
    },
  });

  router.post("/register", limiter, async (req, res) => {
    const user = await register(registerSchema.parse(req.body));
    await sendSession(res, 201, user, await issueRefreshToken(user.id));
  });

  router.post("/login", limiter, async (req, res) => {
    const user = await login(loginSchema.parse(req.body));
    await sendSession(res, 200, user, await issueRefreshToken(user.id));
  });

  router.post("/refresh", async (req, res) => {
    const token: unknown = req.cookies[REFRESH_COOKIE];
    if (typeof token !== "string") {
      throw new HttpError(401, "INVALID_REFRESH_TOKEN", "Please log in again");
    }
    const { user, refreshToken } = await rotateRefreshToken(token);
    await sendSession(res, 200, user, refreshToken);
  });

  router.post("/logout", async (req, res) => {
    const token: unknown = req.cookies[REFRESH_COOKIE];
    if (typeof token === "string") await revokeSession(token);
    res.clearCookie(REFRESH_COOKIE, cookieOptions).status(204).end();
  });

  router.get("/me", requireAuth, async (req, res) => {
    const user = await db.user.findUnique({ where: { id: req.user!.id } });
    if (!user) throw new HttpError(401, "INVALID_TOKEN", "Account no longer exists");
    res.json({ user: toPublicUser(user) });
  });

  return router;
}
