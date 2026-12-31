import { randomUUID } from "node:crypto";
import request from "supertest";
import { createApp } from "../src/app.js";

export const app = createApp({ loginLimit: 1000 });

// Unique emails keep tests independent, with no need to wipe tables.
export const newUser = (extra: object = {}) => ({
  email: `${randomUUID()}@example.com`,
  password: "correct-horse",
  name: "Test User",
  ...extra,
});

export const post = (path: string, body: object = {}, cookie?: string) => {
  const req = request(app).post(path);
  if (cookie) req.set("Cookie", cookie);
  return req.send(body);
};

export const get = (path: string, token?: string) => {
  const req = request(app).get(path);
  if (token) req.set("Authorization", `Bearer ${token}`);
  return req;
};

export const refreshCookie = (res: request.Response): string =>
  res.get("Set-Cookie")![0]!.split(";")[0]!;

/** Signs up a user and returns requests that are already logged in. */
export async function signUp(role: "PLAYER" | "OWNER") {
  const { body } = await post("/api/auth/register", newUser({ role }));
  const auth = { Authorization: `Bearer ${body.accessToken}` };
  return {
    id: body.user.id as string,
    get: (path: string) => request(app).get(path).set(auth),
    post: (path: string, data: object = {}) => request(app).post(path).set(auth).send(data),
    patch: (path: string, data: object) => request(app).patch(path).set(auth).send(data),
  };
}

export const courtInput = (extra: object = {}) => ({
  name: "Stadium",
  city: "Cairo",
  pricePerHour: 20000,
  opensAt: 10 * 60,
  closesAt: 26 * 60,
  ...extra,
});

/** A Cairo date a few days from now, inside the booking window. */
export const daysAhead = (days: number) =>
  Temporal.Now.plainDateISO("Africa/Cairo").add({ days }).toString();
