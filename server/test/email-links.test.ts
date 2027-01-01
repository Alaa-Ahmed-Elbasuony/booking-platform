import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { db } from "../src/db.js";
import { type Mail, mailer } from "../src/mail.js";
import { verification } from "../src/middleware/auth.js";
import { courtInput, get, newUser, post, refreshCookie, signUp } from "./helpers.js";

let inbox: Mail[] = [];
beforeEach(() => {
  inbox = [];
  mailer.send = async (mail) => void inbox.push(mail);
});
afterEach(() => {
  verification.required = false;
});

const tokenIn = (mail: Mail) => mail.text.match(/#token=([\w-]+)/)![1]!;

/** Emails go out after the answer, so wait for them. */
const mailTo = (to: string, about: string) =>
  vi.waitFor(() => {
    const mail = inbox.find((m) => m.to === to && m.subject.includes(about));
    if (!mail) throw new Error(`No "${about}" email yet`);
    return mail;
  });

async function registered() {
  const user = newUser();
  const res = await post("/api/auth/register", user);
  const verifyToken = tokenIn(await mailTo(user.email, "Confirm"));
  return { user, res, verifyToken, id: res.body.user.id as string, accessToken: res.body.accessToken as string };
}

async function forgot(email: string) {
  expect((await post("/api/auth/forgot-password", { email })).status).toBe(204);
  return tokenIn(await mailTo(email, "Reset"));
}

describe("confirming an email", () => {
  it("works once, with the link that was sent", async () => {
    const { verifyToken, accessToken, id } = await registered();
    const stored = await db.emailLink.findFirstOrThrow({ where: { userId: id } });
    expect(stored.tokenHash).not.toContain(verifyToken);

    expect((await post("/api/auth/verify-email", { token: verifyToken })).status).toBe(204);
    expect((await get("/api/auth/me", accessToken)).body.user.needsVerification).toBe(false);
    const again = await post("/api/auth/verify-email", { token: verifyToken });
    expect(again.body.error.code).toBe("INVALID_LINK");
  });

  it("refuses an expired link", async () => {
    const { verifyToken, id } = await registered();
    await db.emailLink.updateMany({ where: { userId: id }, data: { expiresAt: new Date(0) } });
    expect((await post("/api/auth/verify-email", { token: verifyToken })).status).toBe(400);
  });

  it("does not let a stranger put text into the email", async () => {
    const user = newUser({ name: "Win at http://spam.test" });
    await post("/api/auth/register", user);
    expect((await mailTo(user.email, "Confirm")).text).not.toContain("spam");
  });

  it("sends again only after a while, and the new link replaces the old", async () => {
    const player = await signUp("PLAYER");
    await vi.waitFor(() => expect(inbox).toHaveLength(1));
    await player.post("/api/auth/send-verification");
    expect(inbox).toHaveLength(1);

    await db.emailLink.updateMany({
      where: { userId: player.id },
      data: { createdAt: new Date(Date.now() - 61_000) },
    });
    expect((await player.post("/api/auth/send-verification")).status).toBe(204);
    const [first, second] = inbox.map(tokenIn);
    expect((await post("/api/auth/verify-email", { token: first })).status).toBe(400);
    expect((await post("/api/auth/verify-email", { token: second })).status).toBe(204);
  });

  it("lets the user retry at once when sending failed", async () => {
    const player = await signUp("PLAYER");
    await vi.waitFor(() => expect(inbox).toHaveLength(1));
    await db.emailLink.deleteMany({ where: { userId: player.id } });

    const working = mailer.send;
    mailer.send = async () => {
      throw new Error("mail is down");
    };
    expect((await player.post("/api/auth/send-verification")).status).toBe(502);
    mailer.send = working;
    expect((await player.post("/api/auth/send-verification")).status).toBe(204);
    expect(inbox).toHaveLength(2);
  });

  it("is needed to book or list a court when the site requires it", async () => {
    verification.required = true;
    const owner = await signUp("OWNER");
    const player = await signUp("PLAYER");
    for (const res of [
      await owner.post("/api/courts", courtInput()),
      await player.post("/api/bookings"),
    ]) {
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("EMAIL_NOT_VERIFIED");
    }
    await db.user.update({ where: { id: owner.id }, data: { emailVerifiedAt: new Date() } });
    expect((await owner.post("/api/courts", courtInput())).status).toBe(201);
  });
});

describe("a forgotten password", () => {
  it("is replaced, and every open session ends", async () => {
    const { user, res, accessToken } = await registered();
    const token = await forgot(user.email);

    const password = "brand-new-horse";
    expect((await post("/api/auth/reset-password", { token, password })).status).toBe(204);
    expect((await post("/api/auth/refresh", {}, refreshCookie(res))).status).toBe(401);
    expect((await post("/api/auth/login", user)).status).toBe(401);
    expect((await post("/api/auth/login", { ...user, password })).status).toBe(200);
    // Opening the link proved the inbox is theirs.
    expect((await get("/api/auth/me", accessToken)).body.user.needsVerification).toBe(false);
  });

  it("gives the same answer for an unknown email, and sends nothing", async () => {
    const stranger = newUser().email;
    const unknown = await post("/api/auth/forgot-password", { email: stranger });
    const { user } = await registered();
    const known = await post("/api/auth/forgot-password", { email: user.email });
    await mailTo(user.email, "Reset");
    expect([unknown.status, unknown.body]).toEqual([known.status, known.body]);
    expect(inbox.some((mail) => mail.to === stranger)).toBe(false);
  });

  it("can still be reset after too many wrong logins", async () => {
    const limited = createApp({ loginLimit: 1 });
    const send = (path: string) => request(limited).post(`/api/auth/${path}`).send(newUser());
    await send("login");
    expect((await send("login")).status).toBe(429);
    expect((await send("forgot-password")).status).toBe(204);
    expect((await send("forgot-password")).status).toBe(429);
  });

  it("lets only one of two simultaneous resets use the link", async () => {
    const { user } = await registered();
    const token = await forgot(user.email);
    const results = await Promise.all(
      ["first-password", "second-password"].map((password) =>
        post("/api/auth/reset-password", { token, password }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([204, 400]);
  });

  it("cannot be reset with a confirmation link, and a weak password keeps the link", async () => {
    const { user, verifyToken } = await registered();
    const password = "brand-new-horse";
    expect((await post("/api/auth/reset-password", { token: verifyToken, password })).status).toBe(400);

    const token = await forgot(user.email);
    const weak = await post("/api/auth/reset-password", { token, password: "short" });
    expect(weak.body.error.fields.password).toBeDefined();
    expect((await post("/api/auth/reset-password", { token, password })).status).toBe(204);
  });
});
