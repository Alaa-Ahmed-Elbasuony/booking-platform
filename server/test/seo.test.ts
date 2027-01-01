import { expect, it } from "vitest";
import { env } from "../src/env.js";
import { courtInput, get, signUp } from "./helpers.js";

it("lists the home page and every court in the sitemap", async () => {
  const owner = await signUp("OWNER");
  const { body } = await owner.post("/api/courts", courtInput());

  const res = await get("/sitemap.xml");
  expect(res.type).toBe("application/xml");
  expect(res.get("Cache-Control")).toContain("s-maxage");
  expect(res.text).toContain(`<loc>${env.APP_URL}/</loc>`);
  expect(res.text).toContain(`<loc>${env.APP_URL}/courts/${body.court.id}</loc>`);
});

it("points crawlers to the sitemap and does not hide the API pages depend on", async () => {
  const { text } = await get("/robots.txt");
  expect(text).toContain(`Sitemap: ${env.APP_URL}/sitemap.xml`);
  expect(text).not.toContain("Disallow");
});
