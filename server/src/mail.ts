import { env } from "./env.js";

export type Mail = { to: string; subject: string; text: string; idempotencyKey: string };

/** In development the console stands in for an inbox. */
export const canSendMail =
  env.NODE_ENV !== "production" || Boolean(env.RESEND_API_KEY && env.MAIL_FROM);

/** Sends through Resend. Without a key, prints the email instead. */
export async function sendMail({ idempotencyKey, ...mail }: Mail) {
  // ".example" is reserved and has no inboxes; the demo accounts use it.
  if (!env.RESEND_API_KEY || !env.MAIL_FROM || mail.to.endsWith(".example")) {
    console.log(`[mail] ${mail.to}: ${mail.subject}`);
    // The text can hold a working login link, so it stays out of real logs.
    if (env.NODE_ENV === "development") console.log(mail.text);
    return;
  }
  const res = await fetch(`${env.RESEND_URL}/emails`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify({ from: env.MAIL_FROM, ...mail }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Resend answered ${res.status}: ${await res.text()}`);
}

/** Replaced in tests. */
export const mailer = { send: sendMail };
