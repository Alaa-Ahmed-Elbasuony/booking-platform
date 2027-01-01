import { beforeEach, expect, it } from "vitest";
import { db } from "../src/db.js";
import { courtInput, daysAhead, get, signUp } from "./helpers.js";

type User = Awaited<ReturnType<typeof signUp>>;
type Slot = { startsAt: string; endsAt: string; available: boolean };

let owner: User;
let player: User;
let courtId: string;
let slots: Slot[];
const date = daysAhead(3);

const loadSlots = async (): Promise<Slot[]> =>
  (await get(`/api/courts/${courtId}/slots?date=${date}`)).body.slots;
const book = (slot: number, extra: object = {}, user = player) =>
  user.post("/api/bookings", { courtId, startsAt: slots[slot]!.startsAt, ...extra });

beforeEach(async () => {
  [owner, player] = await Promise.all([signUp("OWNER"), signUp("PLAYER")]);
  courtId = (await owner.post("/api/courts", courtInput())).body.court.id;
  slots = await loadSlots();
});

it("books a slot, prices it on the server, and marks it unavailable", async () => {
  expect(slots.every((s) => s.available)).toBe(true);

  const res = await book(2, { hours: 2, totalPrice: 1 });
  expect(res.status).toBe(201);
  expect(res.body.booking).toMatchObject({ totalPrice: 40000, endsAt: slots[3]!.endsAt });

  const taken = (await loadSlots()).map((s, i) => (s.available ? -1 : i)).filter((i) => i >= 0);
  expect(taken).toEqual([2, 3]);
});

it("gives a slot to exactly one of 50 simultaneous requests", async () => {
  const results = await Promise.all(Array.from({ length: 50 }, () => book(0)));
  const statuses = results.map((r) => r.status);
  expect(statuses.filter((s) => s === 201)).toHaveLength(1);
  expect(statuses.filter((s) => s === 409)).toHaveLength(49);
});

// Without this queue the database still prevents double booking, but
// simultaneous inserts sometimes deadlock for up to a second per request.
it("waits its turn while another booking holds the court", async () => {
  let finished = false;
  let pending: Promise<number>;
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM courts WHERE id = ${courtId}::uuid FOR NO KEY UPDATE`;
    pending = book(0).then((res) => {
      finished = true;
      return res.status;
    });
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(finished).toBe(false);
  });
  expect(await pending!).toBe(201);
});

it("rejects an overlap that only covers part of the booking", async () => {
  await book(3);
  const res = await book(2, { hours: 2 });
  expect(res.status).toBe(409);
  expect(res.body.error.code).toBe("SLOT_TAKEN");
  expect((await book(4)).status).toBe(201);
});

it("rejects times that are not bookable", async () => {
  const shift = (ms: number) => new Date(Date.parse(slots[0]!.startsAt) + ms).toISOString();
  const halfPast = await book(0, { startsAt: shift(30 * 60_000) });
  expect(halfPast.body.error.code).toBe("INVALID_SLOT");
  expect((await book(slots.length - 1, { hours: 2 })).body.error.code).toBe("INVALID_SLOT");

  for (const day of [daysAhead(-1), daysAhead(40)]) {
    const other: Slot[] = (await get(`/api/courts/${courtId}/slots?date=${day}`)).body.slots;
    expect(other.some((s) => s.available)).toBe(false);
    const res = await book(0, { startsAt: other[0]!.startsAt });
    expect(res.body.error.code).toBe("OUTSIDE_WINDOW");
  }
});

it("limits how many upcoming bookings one player can have", async () => {
  for (const i of [0, 1, 2, 3, 4]) expect((await book(i)).status).toBe(201);
  const refused = await book(5);
  expect(refused.status).toBe(409);
  expect(refused.body.error.code).toBe("TOO_MANY_BOOKINGS");

  const [booking] = (await player.get("/api/bookings")).body.bookings;
  await player.post(`/api/bookings/${booking.id}/cancel`);
  expect((await book(5)).status).toBe(201);
});

it("keeps the limit when one player books many courts at once", async () => {
  const courts = await Promise.all(
    Array.from({ length: 10 }, async () => (await owner.post("/api/courts", courtInput())).body.court.id),
  );
  const results = await Promise.all(courts.map((id) => book(0, { courtId: id })));
  expect(results.filter((res) => res.status === 201)).toHaveLength(5);
});

it("allows booking for players only", async () => {
  expect((await book(0, {}, owner)).status).toBe(403);
});

it("lets the player or the owner cancel, and frees the slot", async () => {
  const stranger = await signUp("PLAYER");
  const first = (await book(0)).body.booking.id;

  expect((await stranger.post(`/api/bookings/${first}/cancel`)).status).toBe(404);
  expect((await player.post(`/api/bookings/${first}/cancel`)).body.booking.status).toBe("CANCELLED");
  expect((await player.post(`/api/bookings/${first}/cancel`)).status).toBe(409);

  const second = (await book(0, {}, stranger)).body.booking.id;
  expect((await owner.post(`/api/bookings/${second}/cancel`)).status).toBe(200);
});

it("does not cancel a booking that has started", async () => {
  const { id } = (await book(0)).body.booking;
  await db.booking.update({ where: { id }, data: { startsAt: new Date(Date.now() - 60_000) } });
  expect((await player.post(`/api/bookings/${id}/cancel`)).status).toBe(409);
});

it("shows players their own bookings, and owners the day's bookings", async () => {
  await book(slots.length - 1); // 1am, which still belongs to this working day
  const stranger = await signUp("PLAYER");

  const mine = (await player.get("/api/bookings")).body.bookings;
  expect(mine).toHaveLength(1);
  expect(mine[0].court.name).toBe("Stadium");
  expect((await stranger.get("/api/bookings")).body.bookings).toHaveLength(0);

  const day = (await owner.get(`/api/courts/${courtId}/bookings?date=${date}`)).body.bookings;
  expect(day).toHaveLength(1);
  expect(day[0].player).toEqual({ id: player.id, name: "Test User" });
});
