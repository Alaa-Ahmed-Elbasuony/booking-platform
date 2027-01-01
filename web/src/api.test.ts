import { beforeEach, expect, it, vi } from "vitest";
import { ApiError, api, refreshSession, setSession, subscribeToSession } from "./api";

const user = { id: "1", email: "a@b.co", name: "A", role: "PLAYER" as const, needsVerification: false };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const denied = () => json(401, { error: { code: "INVALID_TOKEN", message: "no" } });

let validToken: string;
let refreshes: number;
let refreshReply: () => Response | Promise<Response>;

beforeEach(() => {
  validToken = "new";
  refreshes = 0;
  refreshReply = () => json(200, { user, accessToken: validToken });
  vi.stubGlobal("fetch", async (url: string, init: { headers: Record<string, string> }) => {
    if (url === "/api/auth/refresh") {
      refreshes++;
      return refreshReply();
    }
    return init.headers.Authorization === `Bearer ${validToken}` ? json(200, { ok: 1 }) : denied();
  });
  subscribeToSession(() => {});
  setSession({ user, accessToken: "old" });
});

it("refreshes once for many expired requests, then retries them all", async () => {
  const results = await Promise.all([api("/a"), api("/b"), api("/c")]);
  expect(results).toEqual([{ ok: 1 }, { ok: 1 }, { ok: 1 }]);
  expect(refreshes).toBe(1);
});

it("ends the session when the refresh token is rejected", async () => {
  const listener = vi.fn();
  subscribeToSession(listener);
  refreshReply = denied;
  await expect(api("/a")).rejects.toMatchObject({ status: 401 });
  expect(listener).toHaveBeenCalledWith(null);
});

it("keeps the session when the refresh fails because of the network", async () => {
  const listener = vi.fn();
  subscribeToSession(listener);
  refreshReply = () => Promise.reject(new TypeError("offline"));
  await expect(refreshSession()).rejects.toBeInstanceOf(ApiError);
  expect(listener).not.toHaveBeenCalled();
});

it("does not try to refresh for a visitor who never logged in", async () => {
  setSession(null);
  await expect(api("/a")).rejects.toMatchObject({ status: 401 });
  expect(refreshes).toBe(0);
});
