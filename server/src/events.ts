import { EventEmitter } from "node:events";
import type { Response } from "express";

// Lives in this process. Running several servers would need a shared channel,
// such as Redis pub/sub; until then, browsers also poll as a fallback.
const courts = new EventEmitter().setMaxListeners(0);
const streams = new Set<Response>();

const HEARTBEAT_MS = 25_000;

export const courtChanged = (courtId: string) => courts.emit(courtId);

/** Keeps the response open and sends a line whenever the court changes. */
export function streamCourt(courtId: string, res: Response) {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    // Asks proxies not to hold lines back.
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();

  // Says only that something changed. The browser then asks for fresh slots,
  // so there is one source of truth and nothing private in the stream.
  const notify = () => res.write("data: changed\n\n");
  const heartbeat = setInterval(() => res.write(": ping\n\n"), HEARTBEAT_MS);
  courts.on(courtId, notify);
  streams.add(res);

  res.on("close", () => {
    clearInterval(heartbeat);
    courts.off(courtId, notify);
    streams.delete(res);
  });
}

/** Open streams never finish by themselves and would block a shutdown. */
export function closeStreams() {
  for (const res of streams) res.end();
}
