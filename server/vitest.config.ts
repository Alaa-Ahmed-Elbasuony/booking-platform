import { defineConfig } from "vitest/config";

// A separate database, so tests never touch development data.
const DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://booking:booking@localhost:5433/booking_test";

export default defineConfig({
  test: {
    globalSetup: "./test/global-setup.ts",
    env: {
      DATABASE_URL,
      JWT_SECRET: "test-secret-that-is-at-least-32-chars",
      NODE_ENV: "test",
    },
  },
});
