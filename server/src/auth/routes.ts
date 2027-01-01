import { type CookieOptions, type Response, Router } from "express";
import { rateLimit } from "express-rate-limit";
import { inBackground } from "../background.js";
import { db } from "../db.js";
import { env } from "../env.js";
import { HttpError } from "../errors.js";
import type { User } from "../generated/prisma/client.js";
import { canSendMail } from "../mail.js";
import { requireAuth } from "../middleware/auth.js";
import { resetPassword, sendLink, verifyEmail } from "./email-links.js";
import {
  forgotPasswordSchema,
  login,
  loginSchema,
  register,
  registerSchema,
  resetPasswordSchema,
  toPublicUser,
  verifyEmailSchema,
} from "./service.js";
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

async function currentUser(id: string): Promise<User> {
  const user = await db.user.findUnique({ where: { id } });
  if (!user) throw new HttpError(401, "INVALID_TOKEN", "Account no longer exists");
  return user;
}

function requireMail() {
  if (!canSendMail) {
    throw new HttpError(503, "MAIL_UNAVAILABLE", "This site cannot send emails yet");
  }
}

export function authRoutes({ loginLimit }: { loginLimit: number }) {
  const router = Router();

  const createLimiter = () =>
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: loginLimit,
      standardHeaders: true,
      legacyHeaders: false,
      handler: () => {
        throw new HttpError(429, "TOO_MANY_REQUESTS", "Too many attempts, try again later");
      },
    });
  const limiter = createLimiter();
  // Counted apart: whoever used up their login attempts needs a reset the most.
  const linkLimiter = createLimiter();

  router.post("/register", limiter, async (req, res) => {
    const user = await register(registerSchema.parse(req.body));
    if (canSendMail) inBackground("verification email", () => sendLink(user, "VERIFY_EMAIL"));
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
    res.json({ user: toPublicUser(await currentUser(req.user!.id)) });
  });

  router.post("/send-verification", linkLimiter, requireAuth, async (req, res) => {
    requireMail();
    const user = await currentUser(req.user!.id);
    if (!user.emailVerifiedAt) {
      try {
        await sendLink(user, "VERIFY_EMAIL");
      } catch (err) {
        console.error("Could not send a verification email", err);
        throw new HttpError(502, "MAIL_FAILED", "The email could not be sent, try again later");
      }
    }
    res.status(204).end();
  });

  router.post("/verify-email", linkLimiter, async (req, res) => {
    await verifyEmail(verifyEmailSchema.parse(req.body).token);
    res.status(204).end();
  });

  router.post("/forgot-password", linkLimiter, async (req, res) => {
    requireMail();
    const { email } = forgotPasswordSchema.parse(req.body);
    // The answer does not wait for any of this, so neither its content nor its
    // timing tells a stranger whether the email has an account.
    inBackground("password reset email", async () => {
      const user = await db.user.findUnique({ where: { email } });
      if (user) await sendLink(user, "RESET_PASSWORD");
    });
    res.status(204).end();
  });

  router.post("/reset-password", linkLimiter, async (req, res) => {
    const { token, password } = resetPasswordSchema.parse(req.body);
    await resetPassword(token, password);
    res.status(204).end();
  });

  return router;
}
