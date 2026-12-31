import { beforeEach, expect, it } from "vitest";
import { db } from "../src/db.js";
import { newUser } from "./helpers.js";

let courtId: string;
let playerId: string;

const at = (hour: number) => new Date(Date.UTC(2030, 0, 1, hour));
const book = (from: number, to: number) =>
  db.booking.create({
    data: { courtId, playerId, startsAt: at(from), endsAt: at(to), totalPrice: 20000 },
  });

beforeEach(async () => {
  const { password, ...data } = newUser();
  const user = await db.user.create({ data: { ...data, passwordHash: password } });
  playerId = user.id;
  const court = await db.court.create({
    data: {
      ownerId: user.id,
      name: "Court",
      city: "Cairo",
      pricePerHour: 20000,
      opensAt: 600,
      closesAt: 1560,
    },
  });
  courtId = court.id;
});

// The booking service queues requests before inserting. This checks the database
// on its own; the 50-request race is in bookings.test.ts.
it("accepts only one of two simultaneous inserts", async () => {
  const results = await Promise.allSettled([book(17, 18), book(17, 18)]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
});

it("rejects partial overlap but allows back-to-back slots", async () => {
  await book(17, 19);
  await expect(book(18, 20)).rejects.toThrow(/bookings_no_overlap/);
  await expect(book(19, 20)).resolves.toBeDefined();
});

it("frees the slot when a booking is cancelled", async () => {
  const { id } = await book(17, 18);
  await db.booking.update({ where: { id }, data: { status: "CANCELLED" } });
  await expect(book(17, 18)).resolves.toBeDefined();
});
