import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { courtInput, get, signUp } from "./helpers.js";

it("lets owners, not players, create courts", async () => {
  const [owner, player] = await Promise.all([signUp("OWNER"), signUp("PLAYER")]);
  expect((await player.post("/api/courts", courtInput())).status).toBe(403);

  const res = await owner.post("/api/courts", courtInput());
  expect(res.status).toBe(201);
  expect(res.body.court.ownerId).toBe(owner.id);
  expect((await get(`/api/courts/${res.body.court.id}`)).status).toBe(200);
  expect((await owner.get("/api/courts/mine")).body.courts).toHaveLength(1);
});

it("stops an owner from editing or viewing bookings of another owner's court", async () => {
  const [owner, rival] = await Promise.all([signUp("OWNER"), signUp("OWNER")]);
  const { id } = (await owner.post("/api/courts", courtInput())).body.court;

  expect((await rival.patch(`/api/courts/${id}`, { pricePerHour: 1 })).status).toBe(403);
  expect((await rival.get(`/api/courts/${id}/bookings?date=2027-01-10`)).status).toBe(403);

  const updated = await owner.patch(`/api/courts/${id}`, { pricePerHour: 30000 });
  expect(updated.body.court).toMatchObject({ pricePerHour: 30000, name: "Stadium" });
});

it("ignores an ownerId sent by the client", async () => {
  const [owner, rival] = await Promise.all([signUp("OWNER"), signUp("OWNER")]);
  const { court } = (await owner.post("/api/courts", courtInput({ ownerId: rival.id }))).body;
  expect(court.ownerId).toBe(owner.id);
});

it("rejects invalid hours, also when only one side is edited", async () => {
  const owner = await signUp("OWNER");
  const bad = await owner.post("/api/courts", courtInput({ opensAt: 600, closesAt: 600 }));
  expect(bad.status).toBe(400);

  const { id } = (await owner.post("/api/courts", courtInput())).body.court;
  expect((await owner.patch(`/api/courts/${id}`, { closesAt: 500 })).status).toBe(400);
});

it("filters by city, ignoring case, in pages of 20", async () => {
  const owner = await signUp("OWNER");
  const city = `City ${randomUUID()}`;
  await Promise.all(
    Array.from({ length: 21 }, () => owner.post("/api/courts", courtInput({ city }))),
  );
  const url = `/api/courts?city=${encodeURIComponent(city.toUpperCase())}`;
  const [first, second] = await Promise.all([get(url), get(`${url}&page=2`)]);
  expect(first.body.courts).toHaveLength(20);
  expect(first.body.totalPages).toBe(2);
  expect(second.body.courts).toHaveLength(1);
});

it("answers bad ids and dates with 4xx", async () => {
  expect((await get("/api/courts/nope")).status).toBe(400);
  expect((await get(`/api/courts/${randomUUID()}`)).status).toBe(404);
  expect((await get(`/api/courts/${randomUUID()}/slots?date=2027-02-30`)).status).toBe(400);
});
