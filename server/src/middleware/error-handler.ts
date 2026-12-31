import type { NextFunction, Request, Response } from "express";
import { ZodError, z } from "zod";
import { HttpError } from "../errors.js";

export function errorHandler(err: unknown, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(err);

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid input",
        fields: z.flattenError(err).fieldErrors,
      },
    });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }
  // express.json() marks its own errors (malformed or oversized body) this way.
  if (err instanceof Error && "expose" in err && err.expose === true && "status" in err) {
    res.status(Number(err.status)).json({ error: { code: "BAD_REQUEST", message: err.message } });
    return;
  }

  // Log the details here, and never send them to the client.
  console.error(err);
  res.status(500).json({ error: { code: "INTERNAL", message: "Something went wrong" } });
}
