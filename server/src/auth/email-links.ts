import { db, lockUser } from "../db.js";
import { env } from "../env.js";
import { HttpError } from "../errors.js";
import type { EmailLinkPurpose } from "../generated/prisma/enums.js";
import { mailer } from "../mail.js";
import { hashPassword } from "./service.js";
import { createToken, hashToken } from "./tokens.js";

const HOUR_MS = 60 * 60 * 1000;
// Stops anyone from flooding an inbox by asking again and again.
const RESEND_AFTER_MS = 60_000;

// No names in these emails: whoever signs up picks the name, so it could carry
// a spam message to someone else's inbox.
const links = {
  VERIFY_EMAIL: {
    page: "verify-email",
    ttlMs: 24 * HOUR_MS,
    subject: "Confirm your email for Mal3ab",
    text: (url: string) =>
      `Confirm this email address for your Mal3ab account:\n\n${url}\n\nThe link works for 24 hours. If you did not create an account, ignore this email.`,
  },
  RESET_PASSWORD: {
    page: "reset-password",
    ttlMs: HOUR_MS,
    subject: "Reset your Mal3ab password",
    text: (url: string) =>
      `Choose a new password for your Mal3ab account:\n\n${url}\n\nThe link works once, for one hour. If you did not ask for it, ignore this email and your password stays the same.`,
  },
} satisfies Record<EmailLinkPurpose, object>;

/** Replaces any older link. Null when one was sent a moment ago. */
async function issueLink(userId: string, purpose: EmailLinkPurpose): Promise<string | null> {
  const token = createToken();
  const issued = await db.$transaction(async (tx) => {
    await lockUser(tx, userId);
    const key = { userId_purpose: { userId, purpose } };
    const now = Date.now();
    const previous = await tx.emailLink.findUnique({ where: key });
    if (previous && now - previous.createdAt.getTime() < RESEND_AFTER_MS) return false;

    const data = {
      tokenHash: hashToken(token),
      createdAt: new Date(now),
      expiresAt: new Date(now + links[purpose].ttlMs),
    };
    await tx.emailLink.upsert({ where: key, update: data, create: { userId, purpose, ...data } });
    return true;
  });
  return issued ? token : null;
}

export async function sendLink(user: { id: string; email: string }, purpose: EmailLinkPurpose) {
  const token = await issueLink(user.id, purpose);
  if (!token) return;

  const { page, subject, text } = links[purpose];
  const tokenHash = hashToken(token);
  try {
    await mailer.send({
      to: user.email,
      subject,
      // After "#", so the browser never sends the token to a server or its logs.
      text: text(`${env.APP_URL}/${page}#token=${token}`),
      idempotencyKey: `link-${tokenHash}`,
    });
  } catch (err) {
    // Nobody has this link, so it must not delay the next attempt.
    await db.emailLink.deleteMany({ where: { tokenHash } });
    throw err;
  }
}

const invalidLink = () =>
  new HttpError(400, "INVALID_LINK", "This link has expired or was already used. Ask for a new one");

const usable = (token: string, purpose: EmailLinkPurpose) => ({
  tokenHash: hashToken(token),
  purpose,
  expiresAt: { gt: new Date() },
});

export async function verifyEmail(token: string) {
  const where = usable(token, "VERIFY_EMAIL");
  const link = await db.emailLink.findFirst({ where });
  if (!link) throw invalidLink();
  await db.$transaction([
    db.user.updateMany({
      where: { id: link.userId, emailVerifiedAt: null },
      data: { emailVerifiedAt: new Date() },
    }),
    db.emailLink.deleteMany({ where }),
  ]);
}

export async function resetPassword(token: string, password: string) {
  const where = usable(token, "RESET_PASSWORD");
  const link = await db.emailLink.findFirst({ where });
  if (!link) throw invalidLink();
  const { userId } = link;
  // Slow on purpose, so it runs before the transaction and not inside it.
  const passwordHash = await hashPassword(password);

  await db.$transaction(async (tx) => {
    // A refresh at the same moment must not leave a new session behind.
    await lockUser(tx, userId);
    // Deleting is what uses the link up: of two simultaneous tries, one finds it.
    const { count } = await tx.emailLink.deleteMany({ where });
    if (count === 0) throw invalidLink();
    await tx.user.update({ where: { id: userId }, data: { passwordHash } });
    // Opening the link also proved that the inbox is theirs.
    await tx.user.updateMany({
      where: { id: userId, emailVerifiedAt: null },
      data: { emailVerifiedAt: new Date() },
    });
    // Whoever knew the old password is logged out everywhere.
    await tx.refreshToken.updateMany({
      where: { userId },
      data: { revokedAt: new Date(), rotatedAt: null },
    });
  });
}
