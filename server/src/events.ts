import type { Response } from "express";
import pg from "pg";
import { pool } from "./db.js";
import { env } from "./env.js";

const CHANNEL = "court_changed";
const HEARTBEAT_MS = 25_000;
// Vercel cuts a request off at 300 seconds. Ending sooner is a clean goodbye,
// and the browser reconnects by itself.
const MAX_STREAM_MS = 280_000;

const streams = new Map<Response, string>();
let listener: Promise<pg.Client> | undefined;

/**
 * Tells every server, through PostgreSQL, that a court's bookings changed.
 * Never throws: the booking is already saved, and browsers also poll.
 */
export async function courtChanged(courtId: string) {
  try {
    await pool.query("SELECT pg_notify($1, $2)", [CHANNEL, courtId]);
  } catch (err) {
    console.error("Could not announce a court change", err);
  }
}

/** One connection per server, shared by all of its streams. */
function startListening(): Promise<pg.Client> {
  const client = new pg.Client({ connectionString: env.DATABASE_URL, keepAlive: true });
  const connecting = client
    .connect()
    .then(() => client.query(`LISTEN ${CHANNEL}`))
    .then(() => client);

  client.on("notification", ({ payload }) => {
    for (const [res, courtId] of streams) {
      // Says only that something changed. The browser then asks for fresh slots,
      // so there is one source of truth and nothing private in the stream.
      if (courtId === payload) res.write("data: changed\n\n");
    }
  });
  client.on("error", (err) => console.error("Live updates connection lost", err.message));
  client.on("end", () => {
    if (listener !== connecting) return;
    listener = undefined;
    // Browsers reconnect and refresh, which also covers what was missed.
    closeStreams();
  });
  return connecting;
}

function stopListeningIfUnused() {
  if (streams.size > 0 || !listener) return;
  const unused = listener;
  listener = undefined;
  unused.then((client) => client.end()).catch(() => {});
}

/** Keeps the response open and sends a line whenever the court changes. */
export async function streamCourt(courtId: string, res: Response) {
  // Already left: "close" has fired and will not fire again to clean up.
  if (res.destroyed) return;
  streams.set(res, courtId);
  const heartbeat = setInterval(() => res.headersSent && res.write(": ping\n\n"), HEARTBEAT_MS);
  const goodbye = setTimeout(() => res.end(), MAX_STREAM_MS);
  res.on("close", () => {
    clearInterval(heartbeat);
    clearTimeout(goodbye);
    streams.delete(res);
    stopListeningIfUnused();
  });

  // Listen first: once the browser sees "open", no change can be missed.
  const mine = (listener ??= startListening());
  try {
    await mine;
  } catch (err) {
    if (listener === mine) listener = undefined;
    throw err;
  }
  res.set({
    "Content-Type": "text/event-stream",
    // Asks proxies not to hold lines back.
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
}

/** Open streams never finish by themselves and would block a shutdown. */
export function closeStreams() {
  for (const res of streams.keys()) res.end();
}
