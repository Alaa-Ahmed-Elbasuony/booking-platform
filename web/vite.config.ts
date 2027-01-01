import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// The public address, for links that must be absolute. Vercel provides its domain.
const vercelDomain = process.env.VERCEL_PROJECT_PRODUCTION_URL;
process.env.VITE_SITE_URL ||= vercelDomain ? `https://${vercelDomain}` : "";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    // The browser sees one origin, so the refresh cookie works without CORS.
    proxy: { "/api": process.env.API_URL ?? "http://localhost:4000" },
  },
  test: { include: ["src/**/*.test.ts"] },
});
