import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { db } from "../src/db.js";
import { seedDemo } from "../src/demo.js";
import { newUser, post } from "./helpers.js";

describe("serving the web app", () => {
  const webDist = mkdtempSync(join(tmpdir(), "web-"));
  mkdirSync(join(webDist, "assets"));
  writeFileSync(join(webDist, "index.html"), "<title>app</title>");
  writeFileSync(join(webDist, "assets", "a.js"), "1");
  const app = createApp({ webDist });

  it("answers page addresses with the app", async () => {
    const res = await request(app).get("/courts/123");
    expect(res.text).toContain("<title>app</title>");
    expect(res.get("Cache-Control")).toBe("no-cache");
    expect((await request(app).get("/assets/a.js")).get("Cache-Control")).toContain("immutable");
  });

  it("never answers a missing API route or asset with HTML", async () => {
    for (const path of ["/api/nope", "/assets/old.js"]) {
      const res = await request(app).get(path);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    }
  });

  it("forbids proxies to cache API answers", async () => {
    expect((await request(app).get("/api/courts")).get("Cache-Control")).toBe("no-store");
  });
});

describe("login limit behind a proxy", () => {
  const attempt = (app: ReturnType<typeof createApp>, forwardedFor: string) =>
    request(app).post("/api/auth/login").set("X-Forwarded-For", forwardedFor).send(newUser());

  it("counts each visitor separately, and ignores addresses the visitor made up", async () => {
    const app = createApp({ loginLimit: 1, trustProxy: 1 });
    expect((await attempt(app, "1.1.1.1")).status).toBe(401);
    expect((await attempt(app, "2.2.2.2")).status).toBe(401);
    // The proxy appends the real address last; what comes before is unproven.
    expect((await attempt(app, "9.9.9.9, 1.1.1.1")).status).toBe(429);
  });
});

it("seeds the demo once, however often the server starts", async () => {
  await seedDemo();
  await seedDemo();
  expect(await db.court.count({ where: { owner: { email: "owner@demo.example" } } })).toBe(3);
  const res = await post("/api/auth/login", {
    email: "player@demo.example",
    password: "demo-password",
  });
  expect(res.status).toBe(200);
});
