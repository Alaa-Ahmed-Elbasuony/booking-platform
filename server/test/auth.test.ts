import request from "supertest";
import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { db } from "../src/db.js";
import { app, get, newUser, post, refreshCookie } from "./helpers.js";

describe("register", () => {
  it("creates a player and never returns or stores the plain password", async () => {
    const user = newUser();
    const res = await post("/api/auth/register", user);

    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({
      id: expect.any(String),
      email: user.email,
      name: user.name,
      role: "PLAYER",
      needsVerification: true,
    });
    const row = await db.user.findUniqueOrThrow({ where: { email: user.email } });
    expect(row.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it("puts the refresh token in an httpOnly cookie", async () => {
    const res = await post("/api/auth/register", newUser());
    expect(res.get("Set-Cookie")![0]).toMatch(/HttpOnly/);
    expect(res.get("Set-Cookie")![0]).toMatch(/SameSite=Lax/);
  });

  it("refuses to create an admin", async () => {
    const res = await post("/api/auth/register", newUser({ role: "ADMIN" }));
    expect(res.status).toBe(400);
    expect(res.body.error.fields.role).toBeDefined();
  });

  it("lets only one of two simultaneous signups take an email", async () => {
    const user = newUser();
    const results = await Promise.all([
      post("/api/auth/register", user),
      post("/api/auth/register", { ...user, email: user.email.toUpperCase() }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it("answers malformed JSON with 400", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .set("Content-Type", "application/json")
      .send("{oops");
    expect(res.status).toBe(400);
  });
});

describe("login", () => {
  it("gives the same answer for a wrong password and an unknown email", async () => {
    const user = newUser();
    await post("/api/auth/register", user);

    const wrong = await post("/api/auth/login", { ...user, password: "nope-nope" });
    const unknown = await post("/api/auth/login", newUser());
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);

    expect((await post("/api/auth/login", user)).status).toBe(200);
  });

  it("limits repeated attempts", async () => {
    const limited = createApp({ loginLimit: 2 });
    const attempt = () => request(limited).post("/api/auth/login").send(newUser());
    await attempt();
    await attempt();
    expect((await attempt()).status).toBe(429);
  });
});

describe("refresh and logout", () => {
  it("rotates the token, and revokes the session when an old one is reused later", async () => {
    const signedUp = await post("/api/auth/register", newUser());
    const first = refreshCookie(signedUp);

    const rotated = await post("/api/auth/refresh", {}, first);
    expect(rotated.status).toBe(200);
    const second = refreshCookie(rotated);
    expect(second).not.toBe(first);

    await db.refreshToken.updateMany({
      where: { userId: signedUp.body.user.id, rotatedAt: { not: null } },
      data: { rotatedAt: new Date(Date.now() - 31_000) },
    });
    expect((await post("/api/auth/refresh", {}, first)).status).toBe(401);
    expect((await post("/api/auth/refresh", {}, second)).status).toBe(401);
  });

  it("keeps the session when the answer to a refresh is lost", async () => {
    const cookie = refreshCookie(await post("/api/auth/register", newUser()));
    await post("/api/auth/refresh", {}, cookie); // the browser never gets this answer

    const retry = await post("/api/auth/refresh", {}, cookie);
    expect(retry.status).toBe(200);
    expect((await post("/api/auth/refresh", {}, refreshCookie(retry))).status).toBe(200);
  });

  it("does not let a just-replaced token back in after logout", async () => {
    const first = refreshCookie(await post("/api/auth/register", newUser()));
    const second = refreshCookie(await post("/api/auth/refresh", {}, first));
    await post("/api/auth/logout", {}, second);
    expect((await post("/api/auth/refresh", {}, first)).status).toBe(401);
  });

  it("leaves no working token when a logout races with refreshes", async () => {
    const cookie = refreshCookie(await post("/api/auth/register", newUser()));
    const [, ...refreshes] = await Promise.all([
      post("/api/auth/logout", {}, cookie),
      ...Array.from({ length: 8 }, () => post("/api/auth/refresh", {}, cookie)),
    ]);
    const issued = refreshes.filter((res) => res.status === 200).map(refreshCookie);
    for (const token of [cookie, ...issued]) {
      expect((await post("/api/auth/refresh", {}, token)).status).toBe(401);
    }
  });

  it("rejects an expired refresh token", async () => {
    const res = await post("/api/auth/register", newUser());
    await db.refreshToken.updateMany({
      where: { userId: res.body.user.id },
      data: { expiresAt: new Date(0) },
    });
    expect((await post("/api/auth/refresh", {}, refreshCookie(res))).status).toBe(401);
  });

  it("ends the session on logout", async () => {
    const cookie = refreshCookie(await post("/api/auth/register", newUser()));
    expect((await post("/api/auth/logout", {}, cookie)).status).toBe(204);
    expect((await post("/api/auth/refresh", {}, cookie)).status).toBe(401);
  });
});

describe("permissions", () => {
  it("requires a valid access token", async () => {
    const { body } = await post("/api/auth/register", newUser());
    const forged = await new SignJWT({ role: "ADMIN" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(body.user.id)
      .setExpirationTime("15m")
      .sign(new TextEncoder().encode("a-different-secret-of-32-characters!"));

    expect((await get("/api/auth/me")).status).toBe(401);
    expect((await get("/api/auth/me", forged)).status).toBe(401);
    expect((await get("/api/auth/me", body.accessToken)).body.user).toEqual(body.user);
  });

  it("opens admin routes to admins only", async () => {
    const user = newUser({ role: "OWNER" });
    const owner = await post("/api/auth/register", user);
    expect((await get("/api/admin/users")).status).toBe(401);
    expect((await get("/api/admin/users", owner.body.accessToken)).status).toBe(403);

    await db.user.update({ where: { email: user.email }, data: { role: "ADMIN" } });
    const admin = await post("/api/auth/login", user);
    const res = await get("/api/admin/users", admin.body.accessToken);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain("argon2");
  });
});
