import { z } from "zod";
import { isInBookingWindow, isSlotStart } from "../courts/slots.js";
import { db, lockUser } from "../db.js";
import { HttpError } from "../errors.js";
import { courtChanged } from "../events.js";
import { Prisma } from "../generated/prisma/client.js";
import { payments } from "../payments/gateway.js";
import { recordPayment, refundIfOwed } from "../payments/service.js";

const HOUR_MS = 60 * 60 * 1000;
const HOLD_MS = 10 * 60 * 1000;
const MAX_HOLDS = 3;
const MAX_UPCOMING = 5;

export const createBookingSchema = z.object({
  courtId: z.uuid(),
  startsAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  hours: z.int().min(1).max(3).default(1),
});

const EXCLUSION_VIOLATION = "23P01";

/** Prisma has no error code of its own for exclusion constraints. */
function isOverlapError(err: unknown): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError)) return false;
  const adapterError = err.meta?.driverAdapterError as
    | { cause?: { originalCode?: string } }
    | undefined;
  return adapterError?.cause?.originalCode === EXCLUSION_VIOLATION;
}

/**
 * Books the slot, and opens a payment page when payments are on. The slot is
 * held as PENDING while the player pays, and jobs.ts frees it if they do not.
 */
export async function createBooking(
  playerId: string,
  input: z.infer<typeof createBookingSchema>,
) {
  const { court, ...booking } = await reserveSlot(playerId, input);
  await courtChanged(booking.courtId);
  if (booking.status !== "PENDING" || !payments.gateway) return { booking, checkoutUrl: null };

  // Outside the transaction: a slow payment provider must not hold the lock.
  try {
    const { sessionId, url } = await payments.gateway.openCheckout({
      id: booking.id,
      description: `${court.name}, ${input.hours}h`,
      amount: booking.totalPrice,
    });
    await db.booking.update({
      where: { id: booking.id },
      data: { checkoutSessionId: sessionId },
    });
    return { booking, checkoutUrl: url };
  } catch (err) {
    console.error("Could not open a checkout", err);
    await db.booking.updateMany({
      where: { id: booking.id, status: "PENDING" },
      data: { status: "EXPIRED" },
    });
    await courtChanged(booking.courtId);
    throw new HttpError(502, "PAYMENT_UNAVAILABLE", "Payment is not available now, try again later");
  }
}

async function reserveSlot(
  playerId: string,
  { courtId, startsAt, hours }: z.infer<typeof createBookingSchema>,
) {
  try {
    return await db.$transaction(
      async (tx) => {
        // The limits below count this player's bookings on every court, so two of
        // them must not count at once. Always the player first, then the court.
        await lockUser(tx, playerId);
        // Queue bookings for the same court. The exclusion constraint alone is
        // correct, but simultaneous inserts can deadlock on it, and Postgres
        // then needs about a second to clear each one.
        await tx.$queryRaw`SELECT 1 FROM courts WHERE id = ${courtId}::uuid FOR NO KEY UPDATE`;

        // Read after locking, so the price and hours cannot change under us.
        const court = await tx.court.findUnique({ where: { id: courtId } });
        if (!court) throw new HttpError(404, "COURT_NOT_FOUND", "Court not found");

        const starts = Array.from(
          { length: hours },
          (_, i) => new Date(startsAt.getTime() + i * HOUR_MS),
        );
        if (!starts.every((start) => isSlotStart(court, start))) {
          throw new HttpError(400, "INVALID_SLOT", "The court has no such slot");
        }
        if (!isInBookingWindow(startsAt)) {
          throw new HttpError(400, "OUTSIDE_WINDOW", "Book a future slot within 30 days");
        }

        const totalPrice = court.pricePerHour * hours;
        const mustPay = payments.gateway !== null && totalPrice > 0;
        if (mustPay) {
          // Holding is free, so stop one player from blocking a whole evening.
          const holds = await tx.booking.count({ where: { playerId, status: "PENDING" } });
          if (holds >= MAX_HOLDS) {
            throw new HttpError(409, "TOO_MANY_HOLDS", "Pay for or cancel your other bookings first");
          }
        }

        // Without this, one account could fill a court for a whole month.
        const upcoming = await tx.booking.count({
          where: {
            playerId,
            status: { in: ["PENDING", "CONFIRMED"] },
            startsAt: { gt: new Date() },
          },
        });
        if (upcoming >= MAX_UPCOMING) {
          throw new HttpError(
            409,
            "TOO_MANY_BOOKINGS",
            `You can have ${MAX_UPCOMING} upcoming bookings. Cancel one to book another`,
          );
        }

        return tx.booking.create({
          data: {
            courtId,
            playerId,
            startsAt,
            endsAt: new Date(startsAt.getTime() + hours * HOUR_MS),
            totalPrice,
            ...(mustPay
              ? { status: "PENDING", holdExpiresAt: new Date(Date.now() + HOLD_MS) }
              : { status: "CONFIRMED" }),
          },
          include: { court: { select: { name: true } } },
        });
      },
      { maxWait: 5000 },
    );
  } catch (err) {
    if (isOverlapError(err)) {
      throw new HttpError(409, "SLOT_TAKEN", "Someone just booked this slot");
    }
    throw err;
  }
}

export const listMyBookings = (playerId: string) =>
  db.booking.findMany({
    where: { playerId },
    include: { court: { select: { id: true, name: true, city: true } } },
    orderBy: { startsAt: "desc" },
    take: 50,
  });

/** The player who booked, or the court's owner, may cancel before it starts. */
export async function cancelBooking(id: string, userId: string) {
  const mine = { id, OR: [{ playerId: userId }, { court: { ownerId: userId } }] };

  const { count } = await db.booking.updateMany({
    where: { ...mine, status: { in: ["PENDING", "CONFIRMED"] }, startsAt: { gt: new Date() } },
    data: { status: "CANCELLED" },
  });
  if (count > 0) await settleCancelled(id);

  const booking = await db.booking.findFirst({ where: mine });
  // The same 404 for "missing" and "not yours", so ids reveal nothing.
  if (!booking) throw new HttpError(404, "BOOKING_NOT_FOUND", "Booking not found");
  if (count === 0) {
    throw new HttpError(409, "CANNOT_CANCEL", "This booking has started or is already cancelled");
  }
  await courtChanged(booking.courtId);
  return booking;
}

/**
 * Closes the payment page or returns the money. The booking is already
 * cancelled, so a failure here is not the user's problem: the refund job
 * retries, and a payment that slips through is refunded when it is reported.
 */
async function settleCancelled(id: string) {
  const booking = await db.booking.findUnique({
    where: { id },
    select: { checkoutSessionId: true, paymentId: true },
  });
  try {
    if (booking?.paymentId) await refundIfOwed(id);
    else if (booking?.checkoutSessionId && payments.gateway) {
      const { paymentId } = await payments.gateway.closeCheckout(booking.checkoutSessionId);
      if (paymentId) await recordPayment({ bookingId: id, paymentId });
    }
  } catch (err) {
    console.error("Could not settle a cancelled booking yet", err);
  }
}
