import { Router, raw } from "express";
import { HttpError } from "../errors.js";
import { payments } from "./gateway.js";
import { recordPayment } from "./service.js";

export const paymentRoutes = Router();

// Stripe signs the exact bytes it sends, so the body must stay unparsed.
paymentRoutes.post("/webhook", raw({ type: "application/json" }), async (req, res) => {
  if (!payments.gateway) throw new HttpError(404, "NOT_FOUND", "Payments are not enabled");

  let payment;
  try {
    payment = payments.gateway.readWebhook(req.body, req.get("Stripe-Signature") ?? "");
  } catch {
    throw new HttpError(400, "INVALID_SIGNATURE", "Webhook signature is not valid");
  }
  // If this throws, the 500 tells Stripe to send the event again later.
  if (payment) await recordPayment(payment);
  res.json({ received: true });
});
