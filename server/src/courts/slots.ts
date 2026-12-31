import type { Court } from "../generated/prisma/client.js";

const TIME_ZONE = "Africa/Cairo";
const BOOKING_WINDOW_DAYS = 30;

type Hours = Pick<Court, "opensAt" | "closesAt">;
export type Slot = { startsAt: Date; endsAt: Date };

/** Turns "minutes after midnight on this Cairo date" into an exact moment. */
function momentAt(date: Temporal.PlainDate, minutes: number): Temporal.Instant {
  return date
    .add({ days: Math.floor(minutes / 1440) })
    .toZonedDateTime({
      timeZone: TIME_ZONE,
      plainTime: new Temporal.PlainTime(Math.floor((minutes % 1440) / 60), minutes % 60),
    })
    .toInstant();
}

const toDate = (instant: Temporal.Instant) => new Date(instant.epochMilliseconds);

/**
 * One-hour slots for a court's working day, which may run past midnight.
 * Opening and closing are Cairo clock times, but the steps between them are
 * real hours, so days when the clocks change still get correct slots.
 */
export function slotsForDay(court: Hours, date: Temporal.PlainDate): Slot[] {
  const closing = momentAt(date, court.closesAt);
  const slots: Slot[] = [];
  let start = momentAt(date, court.opensAt);
  while (true) {
    const end = start.add({ hours: 1 });
    if (Temporal.Instant.compare(end, closing) > 0) return slots;
    slots.push({ startsAt: toDate(start), endsAt: toDate(end) });
    start = end;
  }
}

/** From this day's opening until the next day's opening. */
export function workingDay(court: Hours, date: Temporal.PlainDate): Slot {
  return {
    startsAt: toDate(momentAt(date, court.opensAt)),
    endsAt: toDate(momentAt(date.add({ days: 1 }), court.opensAt)),
  };
}

/** Does this moment begin one of the court's slots? */
export function isSlotStart(court: Hours, startsAt: Date): boolean {
  const date = Temporal.Instant.fromEpochMilliseconds(startsAt.getTime())
    .toZonedDateTimeISO(TIME_ZONE)
    .toPlainDate();
  // 1am may belong to the working day that opened yesterday.
  return [date, date.subtract({ days: 1 })].some((day) =>
    slotsForDay(court, day).some((slot) => slot.startsAt.getTime() === startsAt.getTime()),
  );
}

export function isInBookingWindow(startsAt: Date, now = new Date()): boolean {
  const last = now.getTime() + BOOKING_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  return startsAt > now && startsAt.getTime() <= last;
}
