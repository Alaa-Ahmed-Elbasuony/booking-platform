import { db } from "./db.js";
import { courtChanged } from "./events.js";
import { type Mail, sendMail } from "./mail.js";
import { payments } from "./payments/gateway.js";
import { owedRefund, recordPayment, refundIfOwed } from "./payments/service.js";

const EVERY_MS = 30_000;
const REMIND_BEFORE_MS = 2 * 60 * 60 * 1000;
const BATCH = 50;

const cairoTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  weekday: "long",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** One failure must not stop the rest; it is simply retried next time. */
async function forEach<T>(name: string, items: T[], work: (item: T) => Promise<unknown>) {
  for (const item of items) {
    try {
      await work(item);
    } catch (err) {
      console.error(`[job] ${name} failed, will retry`, err);
    }
  }
}

/** Frees slots that were held but not paid for in time. */
export async function expireHolds(now = new Date()) {
  const due = await db.booking.findMany({
    where: { status: "PENDING", holdExpiresAt: { lte: now } },
    select: { id: true, courtId: true, checkoutSessionId: true },
    orderBy: { holdExpiresAt: "asc" },
    take: BATCH,
  });
  await forEach("expire hold", due, async ({ id, courtId, checkoutSessionId }) => {
    // Close the payment page before freeing the slot, so nobody can pay for a
    // slot that is gone. It may also turn out they paid and the webhook is late.
    if (checkoutSessionId) {
      if (!payments.gateway) throw new Error("Payments were turned off with a hold open");
      const { paymentId } = await payments.gateway.closeCheckout(checkoutSessionId);
      if (paymentId) return recordPayment({ bookingId: id, paymentId });
    }
    const { count } = await db.booking.updateMany({
      where: { id, status: "PENDING" },
      data: { status: "EXPIRED" },
    });
    if (count > 0) await courtChanged(courtId);
  });
}

/** Retries refunds that could not be made at the moment of cancelling. */
export async function refundCancelled() {
  const owed = await db.booking.findMany({ where: owedRefund, select: { id: true }, take: BATCH });
  await forEach("refund", owed, ({ id }) => refundIfOwed(id));
}

export async function sendReminders(now = new Date(), send: (mail: Mail) => Promise<void> = sendMail) {
  const due = await db.booking.findMany({
    where: {
      status: "CONFIRMED",
      remindedAt: null,
      startsAt: { gt: now, lte: new Date(now.getTime() + REMIND_BEFORE_MS) },
    },
    select: {
      id: true,
      startsAt: true,
      court: { select: { name: true, city: true } },
      player: { select: { email: true, name: true } },
    },
    take: BATCH,
  });
  await forEach("reminder", due, async ({ id, startsAt, court, player }) => {
    // Claim it first, so two servers do not both send it.
    const claim = await db.booking.updateMany({
      where: { id, status: "CONFIRMED", remindedAt: null },
      data: { remindedAt: now },
    });
    if (claim.count === 0) return;
    try {
      await send({
        to: player.email,
        subject: `Your match at ${court.name} is coming up`,
        text: `Hi ${player.name},\n\nYou are booked at ${court.name}, ${court.city} on ${cairoTime.format(startsAt)}.\n\nEnjoy the game!`,
        idempotencyKey: `reminder-${id}`,
      });
    } catch (err) {
      await db.booking.update({ where: { id }, data: { remindedAt: null } });
      throw err;
    }
  });
}

async function deleteExpiredTokens(now = new Date()) {
  const expired = { where: { expiresAt: { lt: now } } };
  await db.refreshToken.deleteMany(expired);
  await db.emailLink.deleteMany(expired);
}

/**
 * The database is the queue: every pass looks for work that is due. Nothing is
 * lost in a restart, and work that came due while the server slept is caught up.
 */
export async function runJobs() {
  for (const job of [expireHolds, refundCancelled, sendReminders, deleteExpiredTokens]) {
    await job().catch((err: unknown) => console.error(`[job] ${job.name} failed`, err));
  }
}

/** For a server that stays up. On Vercel, vercel.ts calls runJobs instead. */
export function startJobs(): () => Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;
  let current = Promise.resolve();

  // The next pass is scheduled after this one ends, so they never overlap.
  function run() {
    current = runJobs().finally(() => {
      if (!stopped) timer = setTimeout(run, EVERY_MS);
    });
  }
  run();

  return () => {
    stopped = true;
    clearTimeout(timer);
    return current;
  };
}
