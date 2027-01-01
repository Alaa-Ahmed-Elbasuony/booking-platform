import { z } from "zod";

// Hosting dashboards save a field left blank as an empty string.
const optional = <T extends z.ZodType>(type: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), type.optional());

const vercelDomain = process.env.VERCEL_PROJECT_PRODUCTION_URL;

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
  // Where players return after paying. Vercel provides its production domain.
  APP_URL: z.url().default(vercelDomain ? `https://${vercelDomain}` : "http://localhost:5173"),
  // Test keys only: this is a demo and must never take real money.
  STRIPE_SECRET_KEY: optional(z.string().regex(/^(sk|rk)_test_/, "Use a Stripe test key")),
  STRIPE_WEBHOOK_SECRET: optional(z.string().startsWith("whsec_")),
  RESEND_API_KEY: optional(z.string()),
  MAIL_FROM: optional(z.string()),
  // Tests point this at a stand-in.
  RESEND_URL: z.url().default("https://api.resend.com"),
  // Turn on only when emails reach everyone, or new users could not book.
  REQUIRE_VERIFIED_EMAIL: z.stringbool().default(false),
}).refine((e) => !e.REQUIRE_VERIFIED_EMAIL || (e.RESEND_API_KEY && e.MAIL_FROM), {
  error: "Needs RESEND_API_KEY and MAIL_FROM",
  path: ["REQUIRE_VERIFIED_EMAIL"],
});

// Fail at startup, not on the first request that needs a missing value.
const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Invalid environment:\n${z.prettifyError(parsed.error)}`);
}

export const env = parsed.data;
