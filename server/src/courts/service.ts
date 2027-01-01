import { z } from "zod";
import { db } from "../db.js";
import { HttpError } from "../errors.js";
import { courtChanged } from "../events.js";
import type { Court } from "../generated/prisma/client.js";
import { isInBookingWindow, slotsForDay, workingDay } from "./slots.js";

const fields = z.object({
  name: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(60),
  pricePerHour: z.int().min(0).max(10_000_000),
  opensAt: z.int().min(0).max(1439),
  closesAt: z.int().min(60).max(2879),
});

export const createCourtSchema = fields;
export const updateCourtSchema = fields.partial();

export const listCourtsSchema = z.object({
  city: z.string().trim().min(1).max(60).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

export const dateSchema = z.object({
  date: z.iso.date().transform((value) => Temporal.PlainDate.from(value)),
});

const PAGE_SIZE = 20;

function checkHours({ opensAt, closesAt }: Pick<Court, "opensAt" | "closesAt">) {
  const minutes = closesAt - opensAt;
  if (minutes < 60 || minutes > 1440) {
    throw new HttpError(400, "INVALID_HOURS", "A court must open for between 1 and 24 hours");
  }
}

export async function getCourt(id: string): Promise<Court> {
  const court = await db.court.findUnique({ where: { id } });
  if (!court) throw new HttpError(404, "COURT_NOT_FOUND", "Court not found");
  return court;
}

/** Having the OWNER role is not enough: it must be this owner's court. */
async function getOwnedCourt(id: string, ownerId: string): Promise<Court> {
  const court = await getCourt(id);
  if (court.ownerId !== ownerId) {
    throw new HttpError(403, "FORBIDDEN", "This court belongs to someone else");
  }
  return court;
}

export async function listCourts({ city, page }: z.infer<typeof listCourtsSchema>) {
  const where = city ? { city: { equals: city, mode: "insensitive" as const } } : {};
  const [courts, total] = await Promise.all([
    db.court.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    db.court.count({ where }),
  ]);
  return { courts, page, totalPages: Math.ceil(total / PAGE_SIZE) };
}

export const listOwnedCourts = (ownerId: string) =>
  db.court.findMany({ where: { ownerId }, orderBy: { createdAt: "desc" } });

export function createCourt(ownerId: string, input: z.infer<typeof createCourtSchema>) {
  checkHours(input);
  return db.court.create({ data: { ...input, ownerId } });
}

export async function updateCourt(
  id: string,
  ownerId: string,
  input: z.infer<typeof updateCourtSchema>,
) {
  const court = await getOwnedCourt(id, ownerId);
  checkHours({ ...court, ...input });
  const updated = await db.court.update({ where: { id }, data: input });
  await courtChanged(id);
  return updated;
}

export async function getSlots(id: string, date: Temporal.PlainDate) {
  const court = await getCourt(id);
  const day = workingDay(court, date);
  const booked = await db.booking.findMany({
    where: {
      courtId: id,
      status: { in: ["PENDING", "CONFIRMED"] },
      startsAt: { lt: day.endsAt },
      endsAt: { gt: day.startsAt },
    },
    select: { startsAt: true, endsAt: true },
  });

  return slotsForDay(court, date).map((slot) => ({
    ...slot,
    available:
      isInBookingWindow(slot.startsAt) &&
      !booked.some((b) => b.startsAt < slot.endsAt && b.endsAt > slot.startsAt),
  }));
}

export async function getCourtBookings(id: string, ownerId: string, date: Temporal.PlainDate) {
  const day = workingDay(await getOwnedCourt(id, ownerId), date);
  return db.booking.findMany({
    where: { courtId: id, startsAt: { gte: day.startsAt, lt: day.endsAt } },
    include: { player: { select: { id: true, name: true } } },
    orderBy: { startsAt: "asc" },
  });
}
