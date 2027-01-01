import { waitUntil } from "@vercel/functions";

/**
 * Finishes work after the answer is sent. Vercel would otherwise pause the
 * server right away; anywhere else waitUntil does nothing and the work just runs.
 */
export function inBackground(name: string, work: () => Promise<unknown>) {
  waitUntil(work().catch((err: unknown) => console.error(`[background] ${name} failed`, err)));
}
