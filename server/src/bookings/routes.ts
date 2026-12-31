import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { idSchema } from "../validation.js";
import { cancelBooking, createBooking, createBookingSchema, listMyBookings } from "./service.js";

export const bookingRoutes = Router();

bookingRoutes.use(requireAuth);

bookingRoutes.post("/", requireRole("PLAYER"), async (req, res) => {
  const booking = await createBooking(req.user!.id, createBookingSchema.parse(req.body));
  res.status(201).json({ booking });
});

bookingRoutes.get("/", requireRole("PLAYER"), async (req, res) => {
  res.json({ bookings: await listMyBookings(req.user!.id) });
});

bookingRoutes.post("/:id/cancel", async (req, res) => {
  const { id } = idSchema.parse(req.params);
  res.json({ booking: await cancelBooking(id, req.user!.id) });
});
