import { Router } from "express";
import { streamCourt } from "../events.js";
import { requireAuth, requireRole, requireVerifiedEmail } from "../middleware/auth.js";
import { idSchema } from "../validation.js";
import {
  createCourt,
  createCourtSchema,
  dateSchema,
  getCourt,
  getCourtBookings,
  getSlots,
  listCourts,
  listCourtsSchema,
  listOwnedCourts,
  updateCourt,
  updateCourtSchema,
} from "./service.js";

export const courtRoutes = Router();
const ownerOnly = requireRole("OWNER");

courtRoutes.get("/", async (req, res) => {
  res.json(await listCourts(listCourtsSchema.parse(req.query)));
});

// Must stay above "/:id", or Express would read "mine" as an id.
courtRoutes.get("/mine", requireAuth, ownerOnly, async (req, res) => {
  res.json({ courts: await listOwnedCourts(req.user!.id) });
});

courtRoutes.post("/", requireAuth, ownerOnly, requireVerifiedEmail, async (req, res) => {
  const court = await createCourt(req.user!.id, createCourtSchema.parse(req.body));
  res.status(201).json({ court });
});

courtRoutes.get("/:id", async (req, res) => {
  const { id } = idSchema.parse(req.params);
  res.json({ court: await getCourt(id) });
});

courtRoutes.patch("/:id", requireAuth, ownerOnly, async (req, res) => {
  const { id } = idSchema.parse(req.params);
  res.json({ court: await updateCourt(id, req.user!.id, updateCourtSchema.parse(req.body)) });
});

courtRoutes.get("/:id/slots", async (req, res) => {
  const { id } = idSchema.parse(req.params);
  res.json({ slots: await getSlots(id, dateSchema.parse(req.query).date) });
});

courtRoutes.get("/:id/events", async (req, res) => {
  const { id } = idSchema.parse(req.params);
  await getCourt(id);
  await streamCourt(id, res);
});

courtRoutes.get("/:id/bookings", requireAuth, ownerOnly, async (req, res) => {
  const { id } = idSchema.parse(req.params);
  const { date } = dateSchema.parse(req.query);
  res.json({ bookings: await getCourtBookings(id, req.user!.id, date) });
});
