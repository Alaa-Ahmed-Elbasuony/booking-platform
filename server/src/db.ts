import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { env } from "./env.js";
import { PrismaClient } from "./generated/prisma/client.js";

export const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 10 });
// The host may drop idle connections. Without a listener that would be a crash.
pool.on("error", (err) => console.error("Idle database connection lost", err.message));

export const db = new PrismaClient({
  adapter: new PrismaPg(pool, { disposeExternalPool: true }),
  // Payment references are for us, so no API answer includes them by accident.
  omit: { booking: { checkoutSessionId: true, paymentId: true } },
});
