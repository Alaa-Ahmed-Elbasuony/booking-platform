import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// Real environment variables win over .env, so tests and CI can point elsewhere.
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Optional here so that `prisma generate` works without a database.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
