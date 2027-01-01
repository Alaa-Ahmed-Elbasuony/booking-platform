import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  PORT: z.coerce.number().int().default(4000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  // Folder of the built React app. Unset in development, where Vite serves it.
  WEB_DIST: z.string().optional(),
  // How many proxies in front of us to believe about the visitor's IP.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  SEED_DEMO: z.stringbool().default(false),
});

// Fail at startup, not on the first request that needs a missing value.
const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
}

export const env = parsed.data;
