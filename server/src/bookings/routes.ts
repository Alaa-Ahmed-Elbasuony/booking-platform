import { Router } from "express";
import { requireAuth, requireRole, requireVerifiedEmail } from "../middleware/auth.js";
import { resumeCheckout } from "../payments/service.js";
import { idSchema } from "../validation.js";
import { cancelBooking, createBooking, createBookingSchema, listMyBookings } from "./service.js";

export const bookingRoutes = Router();

bookingRoutes.use(requireAuth);

bookingRoutes.post("/", requireRole("PLAYER"), requireVerifiedEmail, async (req, res) => {
  res.status(201).json(await createBooking(req.user!.id, createBookingSchema.parse(req.body)));
});

bookingRoutes.get("/", requireRole("PLAYER"), async (req, res) => {
  res.json({ bookings: await listMyBookings(req.user!.id) });
});

bookingRoutes.post("/:id/checkout", requireRole("PLAYER"), async (req, res) => {
  const { id } = idSchema.parse(req.params);
  res.json({ checkoutUrl: await resumeCheckout(id, req.user!.id) });
});

bookingRoutes.post("/:id/cancel", async (req, res) => {
  const { id } = idSchema.parse(req.params);
  res.json({ booking: await cancelBooking(id, req.user!.id) });
});
