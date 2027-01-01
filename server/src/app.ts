import { join } from "node:path";
import cookieParser from "cookie-parser";
import express, { type RequestHandler } from "express";
import helmet from "helmet";
import { adminRoutes } from "./admin/routes.js";
import { authRoutes } from "./auth/routes.js";
import { bookingRoutes } from "./bookings/routes.js";
import { courtRoutes } from "./courts/routes.js";
import { HttpError } from "./errors.js";
import { errorHandler } from "./middleware/error-handler.js";
import { paymentRoutes } from "./payments/routes.js";
import { seoRoutes } from "./seo.js";

// Separate from server.ts so tests can use the app without opening a port.
type Options = {
  loginLimit?: number;
  trustProxy?: number;
  webDist?: string;
  /** Runs ahead of everything else, on every request. */
  before?: RequestHandler;
};

const notFound = () => {
  throw new HttpError(404, "NOT_FOUND", "Route not found");
};

export function createApp({ loginLimit = 20, trustProxy = 0, webDist, before }: Options = {}) {
  const app = express();
  app.set("trust proxy", trustProxy);

  if (before) app.use(before);
  app.use(helmet());
  // Answers are personal and change quickly, so no CDN or proxy may keep them.
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  // Before express.json(): the webhook needs the raw body.
  app.use("/api/payments", paymentRoutes);
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  // Does not touch the database: frequent checks would keep it from sleeping.
  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.use("/api/auth", authRoutes({ loginLimit }));
  app.use("/api/admin", adminRoutes);
  app.use("/api/courts", courtRoutes);
  app.use("/api/bookings", bookingRoutes);

  app.use("/api", notFound);
  app.use(seoRoutes);

  if (webDist) {
    // Asset names contain a hash of their content, so they can be cached for good.
    const assets = express.static(join(webDist, "assets"), { immutable: true, maxAge: "1y" });
    app.use("/assets", assets, notFound);
    app.use(express.static(webDist, { index: false }));
    // React Router owns every other address, so a reload on /bookings works.
    app.get("/{*path}", (_req, res) => {
      res.set("Cache-Control", "no-cache").sendFile("index.html", { root: webDist });
    });
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
