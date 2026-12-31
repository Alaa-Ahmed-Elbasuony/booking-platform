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
