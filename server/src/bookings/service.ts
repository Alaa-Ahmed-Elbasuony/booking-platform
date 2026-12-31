import { z } from "zod";
import { isInBookingWindow, isSlotStart } from "../courts/slots.js";
import { db } from "../db.js";
import { HttpError } from "../errors.js";
import { Prisma } from "../generated/prisma/client.js";

const HOUR_MS = 60 * 60 * 1000;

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

export async function createBooking(
  playerId: string,
  { courtId, startsAt, hours }: z.infer<typeof createBookingSchema>,
) {
  try {
    return await db.$transaction(
      async (tx) => {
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

        return tx.booking.create({
          data: {
            courtId,
            playerId,
            startsAt,
            endsAt: new Date(startsAt.getTime() + hours * HOUR_MS),
            totalPrice: court.pricePerHour * hours,
            // Paid at the court for now. Online payment will start as PENDING.
            status: "CONFIRMED",
          },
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

  const booking = await db.booking.findFirst({ where: mine });
  // The same 404 for "missing" and "not yours", so ids reveal nothing.
  if (!booking) throw new HttpError(404, "BOOKING_NOT_FOUND", "Booking not found");
  if (count === 0) {
    throw new HttpError(409, "CANNOT_CANCEL", "This booking has started or is already cancelled");
  }
  return booking;
}
