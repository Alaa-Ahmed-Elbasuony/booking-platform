import http, { type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, it } from "vitest";
import { closeStreams } from "../src/events.js";
import { db } from "../src/db.js";
import { app, courtInput, daysAhead, get, signUp } from "./helpers.js";

it("tells viewers of a court when it changes, and lets the server shut down", async () => {
  const [owner, player] = await Promise.all([signUp("OWNER"), signUp("PLAYER")]);
  const ids: string[] = [];
  for (let i = 0; i < 2; i++) ids.push((await owner.post("/api/courts", courtInput())).body.court.id);

  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  const open = async (id: string) => {
    const res = await fetch(`http://localhost:${port}/api/courts/${id}/events`);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const stream = { text: "", ended: false };
    void (async () => {
      const decoder = new TextDecoder();
      for await (const chunk of res.body!) stream.text += decoder.decode(chunk);
      stream.ended = true;
    })();
    return stream;
  };
  const [watched, other] = await Promise.all([open(ids[0]!), open(ids[1]!)]);

  const { slots } = (await get(`/api/courts/${ids[0]}/slots?date=${daysAhead(2)}`)).body;
  await player.post("/api/bookings", { courtId: ids[0], startsAt: slots[0].startsAt });
  await expect.poll(() => watched.text).toBe("data: changed\n\n");
  expect(other.text).toBe("");

  // As another copy of the server would announce it: only through the database.
  await db.$executeRaw`SELECT pg_notify('court_changed', ${ids[1]})`;
  await expect.poll(() => other.text).toBe("data: changed\n\n");
  expect(watched.text).toBe("data: changed\n\n");

  const closed = new Promise((resolve) => server.close(resolve));
  closeStreams();
  await closed;
  await expect.poll(() => watched.ended).toBe(true);
});

it("lets go of the database when a visitor leaves before the stream starts", async () => {
  const owner = await signUp("OWNER");
  const { id } = (await owner.post("/api/courts", courtInput())).body.court;
  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  const open = () =>
    http.get({ port, path: `/api/courts/${id}/events`, agent: false }).on("error", () => {});
  const listeners = async () => {
    const [row] = await db.$queryRaw<{ count: number }[]>`
      SELECT count(*)::int FROM pg_stat_activity
      WHERE datname = current_database() AND query LIKE 'LISTEN%'`;
    return row!.count;
  };

  const left = new Promise<void>((resolve) => {
    server.prependOnceListener("request", (_req: unknown, res: ServerResponse) => {
      res.on("close", resolve);
      early.destroy();
    });
  });
  const early = open();
  await left;

  // A normal visit afterwards: once it ends, nobody is watching.
  const visit = open();
  await new Promise((resolve) => visit.on("response", resolve));
  expect(await listeners()).toBe(1);
  visit.destroy();
  await expect.poll(listeners, { timeout: 3000 }).toBe(0);

  await new Promise((resolve) => server.close(resolve));
});
