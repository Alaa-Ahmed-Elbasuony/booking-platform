import { defineConfig } from "@playwright/test";

const API_PORT = "4100";
const WEB_PORT = "5174";
const MAIL_PORT = "4101";

// Its own ports and database, so it can run while you are developing.
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  fullyParallel: true,
  workers: 3,
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    // Use the installed Edge locally; CI installs Playwright's Chromium.
    channel: process.env.CI ? undefined : "msedge",
    trace: "retain-on-failure",
  },
  webServer: [
    { command: "node e2e/fake-resend.mjs", url: `http://localhost:${MAIL_PORT}/emails`, env: { PORT: MAIL_PORT } },
    {
      command: "npx prisma migrate deploy && npx tsx src/server.ts",
      cwd: "../server",
      url: `http://localhost:${API_PORT}/health`,
      env: {
        DATABASE_URL:
          process.env.E2E_DATABASE_URL ?? "postgresql://booking:booking@localhost:5433/booking_e2e",
        JWT_SECRET: "e2e-secret-that-is-at-least-32-characters",
        PORT: API_PORT,
        APP_URL: `http://localhost:${WEB_PORT}`,
        RESEND_URL: `http://localhost:${MAIL_PORT}`,
        RESEND_API_KEY: "test",
        MAIL_FROM: "Mal3ab <test@example.com>",
      },
    },
    {
      command: `npx vite --port ${WEB_PORT} --bypass-lock`,
      url: `http://localhost:${WEB_PORT}`,
      env: { API_URL: `http://localhost:${API_PORT}` },
    },
  ],
});
