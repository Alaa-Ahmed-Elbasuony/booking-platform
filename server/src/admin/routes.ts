import { Router } from "express";
import { toPublicUser } from "../auth/service.js";
import { db } from "../db.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

export const adminRoutes = Router();

adminRoutes.use(requireAuth, requireRole("ADMIN"));

adminRoutes.get("/users", async (_req, res) => {
  const users = await db.user.findMany({ orderBy: { createdAt: "desc" }, take: 50 });
  res.json({ users: users.map(toPublicUser) });
});
