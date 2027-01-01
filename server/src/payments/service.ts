import { db } from "../db.js";
import { HttpError } from "../errors.js";
import { courtChanged } from "../events.js";
import { type Payment, payments } from "./gateway.js";

/**
 * Records a payment. Stripe may report the same one several times, so every
 * step is a conditional update that does nothing the second time.
 */
export async function recordPayment({ bookingId, paymentId }: Payment) {
  const confirmed = await db.booking.updateManyAndReturn({
    where: { id: bookingId, status: "PENDING" },
    data: { status: "CONFIRMED", paymentId, holdExpiresAt: null },
    select: { courtId: true },
  });
  for (const { courtId } of confirmed) await courtChanged(courtId);
  if (confirmed.length > 0) return;

  // Paid after the booking was cancelled or expired. Keep the payment id, and
  // the rule "paid but not confirmed means refund" takes care of the money.
  await db.booking.updateMany({
    where: { id: bookingId, status: { in: ["CANCELLED", "EXPIRED"] }, paymentId: null },
    data: { paymentId },
  });
  await refundIfOwed(bookingId);
}

/** A booking that was paid for but is not going ahead is owed a refund. */
export const owedRefund = {
  status: { in: ["CANCELLED", "EXPIRED"] as ("CANCELLED" | "EXPIRED")[] },
  paymentId: { not: null },
  refundedAt: null,
};

export async function refundIfOwed(bookingId: string) {
  const booking = await db.booking.findFirst({
    where: { id: bookingId, ...owedRefund },
    select: { paymentId: true },
  });
  if (!booking?.paymentId || !payments.gateway) return;
  await payments.gateway.refund({ bookingId, paymentId: booking.paymentId });
  await db.booking.update({ where: { id: bookingId }, data: { refundedAt: new Date() } });
}

/** Lets a player who left the payment page go back to it. */
export async function resumeCheckout(bookingId: string, playerId: string): Promise<string> {
  const booking = await db.booking.findFirst({
    where: { id: bookingId, playerId },
    select: { status: true, checkoutSessionId: true },
  });
  if (!booking) throw new HttpError(404, "BOOKING_NOT_FOUND", "Booking not found");

  const url =
    booking.status === "PENDING" && booking.checkoutSessionId
      ? await payments.gateway?.checkoutUrl(booking.checkoutSessionId)
      : null;
  if (!url) throw new HttpError(409, "NOT_PAYABLE", "This booking is no longer waiting for payment");
  return url;
}
