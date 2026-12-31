import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { adminRoutes } from "./admin/routes.js";
import { authRoutes } from "./auth/routes.js";
import { bookingRoutes } from "./bookings/routes.js";
import { courtRoutes } from "./courts/routes.js";
import { HttpError } from "./errors.js";
import { errorHandler } from "./middleware/error-handler.js";

// Separate from server.ts so tests can use the app without opening a port.
export function createApp({ loginLimit = 20 } = {}) {
  const app = express();

  app.use(helmet());
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.use("/api/auth", authRoutes({ loginLimit }));
  app.use("/api/admin", adminRoutes);
  app.use("/api/courts", courtRoutes);
  app.use("/api/bookings", bookingRoutes);

  app.use(() => {
    throw new HttpError(404, "NOT_FOUND", "Route not found");
  });
  app.use(errorHandler);

  return app;
}
