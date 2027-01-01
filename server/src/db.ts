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

/** What `db` and a transaction on it have in common, as far as we need. */
export type Tx = Pick<typeof db, "refreshToken" | "$queryRaw">;

/** Makes transactions about the same user take turns, until this one ends. */
export const lockUser = (tx: Tx, userId: string) =>
  tx.$queryRaw`SELECT 1 FROM users WHERE id = ${userId}::uuid FOR NO KEY UPDATE`;
