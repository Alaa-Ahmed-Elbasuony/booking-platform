import Stripe from "stripe";
import { env } from "../env.js";

export type Payment = { bookingId: string; paymentId: string };

/** Everything the app needs from a payment provider, and nothing about Stripe. */
export type Gateway = {
  openCheckout(booking: {
    id: string;
    description: string;
    amount: number;
  }): Promise<{ sessionId: string; url: string }>;
  /** Null when this checkout can no longer be paid. */
  checkoutUrl(sessionId: string): Promise<string | null>;
  /**
   * Makes sure nobody can pay from now on, and returns the payment if someone
   * already did. Throws when neither is certain.
   */
  closeCheckout(sessionId: string): Promise<{ paymentId: string | null }>;
  /** Safe to repeat: the customer is refunded once. */
  refund(payment: Payment): Promise<void>;
  /** Verifies a webhook and returns the payment it reports, if any. */
  readWebhook(body: Buffer, signature: string): Payment | null;
};

// Stripe requires at least 30 minutes. We close checkouts ourselves, earlier.
const SESSION_MINUTES = 31;

const paidWith = (session: Stripe.Checkout.Session): string | null => {
  if (session.payment_status !== "paid") return null;
  const payment = session.payment_intent;
  return typeof payment === "string" ? payment : (payment?.id ?? null);
};

export function createStripeGateway(
  secretKey: string,
  webhookSecret: string,
  appUrl: string,
  config: Stripe.StripeConfig = {},
): Gateway {
  const stripe = new Stripe(secretKey, { maxNetworkRetries: 2, timeout: 10_000, ...config });

  return {
    async openCheckout({ id, description, amount }) {
      const session = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          // Cards confirm at once. Slower methods could outlive the hold.
          allowed_payment_method_types: ["card"],
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: "egp",
                unit_amount: amount,
                product_data: { name: description },
              },
            },
          ],
          metadata: { bookingId: id },
          expires_at: Math.floor(Date.now() / 1000) + SESSION_MINUTES * 60,
          success_url: `${appUrl}/bookings?paid=1`,
          cancel_url: `${appUrl}/bookings`,
        },
        { idempotencyKey: `checkout-${id}` },
      );
      if (!session.url) throw new Error("Stripe returned a checkout without a URL");
      return { sessionId: session.id, url: session.url };
    },

    async checkoutUrl(sessionId) {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      return session.status === "open" ? session.url : null;
    },

    async closeCheckout(sessionId) {
      try {
        await stripe.checkout.sessions.expire(sessionId);
        return { paymentId: null };
      } catch {
        // Only open sessions can expire, so find out how this one ended.
        const session = await stripe.checkout.sessions.retrieve(sessionId);
        const paymentId = paidWith(session);
        if (paymentId || session.status === "expired") return { paymentId };
        throw new Error(`Checkout ${sessionId} is still ${session.status}`);
      }
    },

    async refund({ bookingId, paymentId }) {
      try {
        await stripe.refunds.create(
          { payment_intent: paymentId },
          { idempotencyKey: `refund-${bookingId}` },
        );
      } catch (err) {
        if (err instanceof Stripe.errors.StripeError && err.code === "charge_already_refunded") return;
        throw err;
      }
    },

    readWebhook(body, signature) {
      const event = stripe.webhooks.constructEvent(body, signature, webhookSecret);
      if (event.type !== "checkout.session.completed") return null;
      const paymentId = paidWith(event.data.object);
      const bookingId = event.data.object.metadata?.bookingId;
      return paymentId && bookingId ? { bookingId, paymentId } : null;
    },
  };
}

/** Without Stripe keys there is no gateway, and players pay at the court. */
export const payments: { gateway: Gateway | null } = {
  gateway:
    env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET
      ? createStripeGateway(env.STRIPE_SECRET_KEY, env.STRIPE_WEBHOOK_SECRET, env.APP_URL)
      : null,
};
