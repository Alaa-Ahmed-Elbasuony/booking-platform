import { randomUUID } from "node:crypto";
import request from "supertest";
import Stripe from "stripe";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../src/db.js";
import { expireHolds, refundCancelled, sendReminders } from "../src/jobs.js";
import type { Mail } from "../src/mail.js";
import { type Gateway, createStripeGateway, payments } from "../src/payments/gateway.js";
import { app, courtInput, daysAhead, get, signUp } from "./helpers.js";

const WEBHOOK_SECRET = "whsec_test";
const real = createStripeGateway("sk_test_x", WEBHOOK_SECRET, "http://localhost");

/** Stands in for Stripe's servers. Webhook checking stays the real code. */
class FakeStripe implements Gateway {
  sessions = new Map<string, { open: boolean; paymentId: string | null }>();
  refunds: string[] = [];
  down = false;

  #reach() {
    if (this.down) throw new Error("Stripe is down");
  }
  async openCheckout({ id }: { id: string }) {
    this.#reach();
    const sessionId = `cs_${id}`;
    this.sessions.set(sessionId, { open: true, paymentId: null });
    return { sessionId, url: `https://pay.test/${sessionId}` };
  }
  async checkoutUrl(sessionId: string) {
    return this.sessions.get(sessionId)?.open ? `https://pay.test/${sessionId}` : null;
  }
  async closeCheckout(sessionId: string) {
    this.#reach();
    const session = this.sessions.get(sessionId);
    if (session) session.open = false;
    return { paymentId: session?.paymentId ?? null };
  }
  async refund({ paymentId }: { paymentId: string }) {
    this.#reach();
    this.refunds.push(paymentId);
  }
  readWebhook = real.readWebhook;

  /** The player pays on Stripe's page. The webhook is sent separately. */
  pay(bookingId: string) {
    const paymentId = `pi_${randomUUID()}`;
    this.sessions.set(`cs_${bookingId}`, { open: false, paymentId });
    return paymentId;
  }
}

function webhook(bookingId: string, paymentId: string, secret = WEBHOOK_SECRET) {
  const payload = JSON.stringify({
    object: "event",
    type: "checkout.session.completed",
    data: { object: { payment_status: "paid", payment_intent: paymentId, metadata: { bookingId } } },
  });
  return request(app)
    .post("/api/payments/webhook")
    .set("Content-Type", "application/json")
    .set("Stripe-Signature", Stripe.webhooks.generateTestHeaderString({ payload, secret }))
    .send(payload);
}

let stripe: FakeStripe;
let owner: Awaited<ReturnType<typeof signUp>>;
let player: Awaited<ReturnType<typeof signUp>>;
let courtId: string;
let starts: string[];

const slotsUrl = () => `/api/courts/${courtId}/slots?date=${daysAhead(3)}`;
const isFree = async (i: number) => (await get(slotsUrl())).body.slots[i].available as boolean;
const book = (i = 0) => player.post("/api/bookings", { courtId, startsAt: starts[i] });
const row = (id: string) =>
  db.booking.findUniqueOrThrow({ where: { id }, omit: { paymentId: false, checkoutSessionId: false } });
const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000);

beforeEach(async () => {
  stripe = new FakeStripe();
  payments.gateway = stripe;
  [owner, player] = await Promise.all([signUp("OWNER"), signUp("PLAYER")]);
  courtId = (await owner.post("/api/courts", courtInput())).body.court.id;
  starts = (await get(slotsUrl())).body.slots.map((s: { startsAt: string }) => s.startsAt);
});

describe("paying", () => {
  it("holds the slot, then confirms it once however often Stripe reports it", async () => {
    const res = await book();
    const { id } = res.body.booking;
    expect(res.body.booking.status).toBe("PENDING");
    expect(res.body.checkoutUrl).toBe(`https://pay.test/cs_${id}`);
    expect(JSON.stringify(res.body.booking)).not.toContain("cs_");
    expect(await isFree(0)).toBe(false);

    const paymentId = stripe.pay(id);
    for (let i = 0; i < 3; i++) expect((await webhook(id, paymentId)).status).toBe(200);
    expect(await row(id)).toMatchObject({ status: "CONFIRMED", paymentId });
    expect(stripe.refunds).toEqual([]);
  });

  it("rejects a webhook that Stripe did not sign", async () => {
    const { id } = (await book()).body.booking;
    expect((await webhook(id, "pi_forged", "whsec_guess")).status).toBe(400);
    expect((await row(id)).status).toBe("PENDING");
  });

  it("frees the slot when the payment page cannot be opened", async () => {
    stripe.down = true;
    expect((await book()).status).toBe(502);
    expect(await isFree(0)).toBe(true);
  });

  it("skips payment for a free court", async () => {
    await owner.patch(`/api/courts/${courtId}`, { pricePerHour: 0 });
    const res = await book();
    expect(res.body).toMatchObject({ booking: { status: "CONFIRMED" }, checkoutUrl: null });
  });

  it("lets only the player return to the payment page, and only while it is open", async () => {
    const { id } = (await book()).body.booking;
    const other = await signUp("PLAYER");
    expect((await other.post(`/api/bookings/${id}/checkout`)).status).toBe(404);
    const resumed = await player.post(`/api/bookings/${id}/checkout`);
    expect(resumed.body.checkoutUrl).toBe(`https://pay.test/cs_${id}`);
    await webhook(id, stripe.pay(id));
    expect((await player.post(`/api/bookings/${id}/checkout`)).status).toBe(409);
  });

  it("limits how many slots one player can hold unpaid", async () => {
    for (const i of [0, 1, 2]) expect((await book(i)).status).toBe(201);
    expect((await book(3)).body.error.code).toBe("TOO_MANY_HOLDS");
  });

  it("keeps that limit when the bookings arrive together, on different courts", async () => {
    const courts = await Promise.all(
      Array.from({ length: 10 }, async () => (await owner.post("/api/courts", courtInput())).body.court.id),
    );
    const results = await Promise.all(
      courts.map((id) => player.post("/api/bookings", { courtId: id, startsAt: starts[0] })),
    );
    expect(results.filter((res) => res.status === 201)).toHaveLength(3);
  });
});

describe("holds that run out", () => {
  it("frees an unpaid slot after 10 minutes, not before", async () => {
    const { id } = (await book()).body.booking;
    await expireHolds(inMinutes(9));
    expect((await row(id)).status).toBe("PENDING");

    await expireHolds(inMinutes(11));
    expect((await row(id)).status).toBe("EXPIRED");
    expect(stripe.sessions.get(`cs_${id}`)!.open).toBe(false);
    expect(await isFree(0)).toBe(true);
  });

  it("confirms instead when the player paid but the webhook never arrived", async () => {
    const { id } = (await book()).body.booking;
    stripe.pay(id);
    await expireHolds(inMinutes(11));
    expect((await row(id)).status).toBe("CONFIRMED");
  });

  it("keeps the slot until Stripe can say whether it was paid", async () => {
    const { id } = (await book()).body.booking;
    stripe.down = true;
    await expireHolds(inMinutes(11));
    expect((await row(id)).status).toBe("PENDING");
    stripe.down = false;
    await expireHolds(inMinutes(11));
    expect((await row(id)).status).toBe("EXPIRED");
  });
});

describe("refunds", () => {
  const paidBooking = async () => {
    const { id } = (await book()).body.booking;
    const paymentId = stripe.pay(id);
    await webhook(id, paymentId);
    return { id, paymentId };
  };

  it("refunds a cancelled booking once", async () => {
    const { id, paymentId } = await paidBooking();
    const res = await player.post(`/api/bookings/${id}/cancel`);
    expect(res.body.booking.refundedAt).not.toBeNull();
    await refundCancelled();
    await webhook(id, paymentId);
    expect(stripe.refunds).toEqual([paymentId]);
  });

  it("cancels even when Stripe is down, and refunds later", async () => {
    const { id, paymentId } = await paidBooking();
    stripe.down = true;
    expect((await owner.post(`/api/bookings/${id}/cancel`)).status).toBe(200);
    expect(await row(id)).toMatchObject({ status: "CANCELLED", refundedAt: null });

    stripe.down = false;
    await refundCancelled();
    expect(stripe.refunds).toEqual([paymentId]);
  });

  it("refunds a payment that arrives after the booking was cancelled", async () => {
    const { id } = (await book()).body.booking;
    await player.post(`/api/bookings/${id}/cancel`);
    expect((await webhook(id, "pi_late_" + id)).status).toBe(200);
    expect(stripe.refunds).toEqual(["pi_late_" + id]);
    expect((await row(id)).status).toBe("CANCELLED");
  });
});

describe("reminders", () => {
  it("reminds once, and tries again if sending failed", async () => {
    const { id } = (await book()).body.booking;
    await webhook(id, stripe.pay(id));
    const soon = new Date(Date.parse(starts[0]!) - 60 * 60_000);
    const mine: Mail[] = [];
    const key = `reminder-${id}`;

    await sendReminders(soon, async (mail) => {
      if (mail.idempotencyKey === key) throw new Error("mail is down");
    });
    for (let i = 0; i < 2; i++) {
      await sendReminders(soon, async (mail) => {
        if (mail.idempotencyKey === key) mine.push(mail);
      });
    }
    expect(mine).toHaveLength(1);
    expect(mine[0]!.text).toContain("10:00 am");
  });
});
