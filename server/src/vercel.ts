import { attachDatabasePool, waitUntil } from "@vercel/functions";
import type { NextFunction, Request, Response } from "express";
import { createApp } from "./app.js";
import { pool } from "./db.js";
import { runJobs } from "./jobs.js";

// The entry point on Vercel, where the server sleeps between requests and there
// may be several copies of it. server.ts is the entry point everywhere else.

const JOBS_EVERY_MS = 30_000;
let lastRun = 0;

/** No timer survives between requests, so visits drive the background jobs. */
function jobsOnVisit(_req: Request, _res: Response, next: NextFunction) {
  if (Date.now() - lastRun > JOBS_EVERY_MS) {
    lastRun = Date.now();
    // Keeps working after the answer is sent, without delaying it.
    waitUntil(runJobs());
  }
  next();
}

// Closes idle connections before Vercel puts this copy to sleep.
attachDatabasePool(pool);

// Vercel overwrites X-Forwarded-For with the visitor's real address.
export default createApp({ trustProxy: 1, before: jobsOnVisit });
