import { Router } from "express";
import { db } from "./db.js";
import { env } from "./env.js";

/** The most addresses one sitemap file may hold. */
const MAX_COURTS = 49_999;

export const seoRoutes = Router();

// /api stays open to crawlers: Google runs the page, and the page needs the API
// to show its courts. Private pages carry a "noindex" tag, which only works if
// crawlers may open them and see it.
seoRoutes.get("/robots.txt", (_req, res) => {
  res.type("text/plain").send(`User-agent: *\nAllow: /\n\nSitemap: ${env.APP_URL}/sitemap.xml\n`);
});

seoRoutes.get("/sitemap.xml", async (_req, res) => {
  const courts = await db.court.findMany({
    select: { id: true },
    orderBy: { createdAt: "desc" },
    take: MAX_COURTS,
  });
  const urls = ["/", ...courts.map(({ id }) => `/courts/${id}`)];
  // The CDN keeps it for an hour, so crawlers do not wake the database.
  res.set("Cache-Control", "public, max-age=0, s-maxage=3600").type("application/xml").send(
    `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((path) => `  <url><loc>${env.APP_URL}${path}</loc></url>`).join("\n")}
</urlset>
`,
  );
});
