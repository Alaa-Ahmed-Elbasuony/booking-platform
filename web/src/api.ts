export type Role = "PLAYER" | "OWNER" | "ADMIN";
export type User = { id: string; email: string; name: string; role: Role; needsVerification: boolean };
export type Session = { user: User; accessToken: string };

export type Court = {
  id: string;
  ownerId: string;
  name: string;
  city: string;
  pricePerHour: number;
  opensAt: number;
  closesAt: number;
};
export type CourtInput = Omit<Court, "id" | "ownerId">;
export type Slot = { startsAt: string; endsAt: string; available: boolean };
export type Booking = {
  id: string;
  courtId: string;
  startsAt: string;
  endsAt: string;
  status: "PENDING" | "CONFIRMED" | "CANCELLED" | "EXPIRED";
  totalPrice: number;
  refundedAt: string | null;
};
/** With a checkoutUrl, the booking is only held until it is paid there. */
export type NewBooking = { booking: Booking; checkoutUrl: string | null };
export type MyBooking = Booking & { court: Pick<Court, "id" | "name" | "city"> };
export type CourtBooking = Booking & { player: Pick<User, "id" | "name"> };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string[]> = {},
  ) {
    super(message);
  }
}

// Kept in memory only. Anything in localStorage could be read by an XSS attack;
// after a page reload the httpOnly cookie gets us a new one.
let accessToken: string | null = null;
let onSessionChange: (session: Session | null) => void = () => {};

export function setSession(session: Session | null) {
  accessToken = session?.accessToken ?? null;
  onSessionChange(session);
}

export function subscribeToSession(listener: typeof onSessionChange) {
  onSessionChange = listener;
}

async function send<T>(path: string, method: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "NETWORK", "Cannot reach the server. Check your connection.");
  }

  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // A proxy answers 502 to 504 by itself when the API behind it is down.
    const fallback =
      res.status >= 502 && res.status <= 504
        ? "The server is not responding. Try again in a minute."
        : "Something went wrong";
    const { code = "UNKNOWN", message = fallback, fields } = data?.error ?? {};
    throw new ApiError(res.status, code, message, fields);
  }
  return data;
}

/**
 * A refresh token works once, and using it twice ends the session. The browser
 * lock makes every tab of the site take turns using the shared cookie.
 */
const withCookieLock = <T>(work: () => Promise<T>): Promise<T> =>
  navigator.locks.request("refresh-cookie", work) as Promise<T>;

let refreshing: Promise<void> | null = null;

/** Many requests can fail at once; they all wait for the same refresh. */
export function refreshSession(): Promise<void> {
  refreshing ??= withCookieLock(async () => {
    try {
      setSession(await send<Session>("/auth/refresh", "POST"));
    } catch (err) {
      // Only a real "no" ends the session. A network failure must not.
      if (err instanceof ApiError && err.status === 401) setSession(null);
      throw err;
    }
  }).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const usedToken = accessToken;
  try {
    return await send<T>(path, method, body);
  } catch (err) {
    const expired = err instanceof ApiError && err.status === 401 && usedToken !== null;
    if (!expired) throw err;
    // Another request may have refreshed already while this one was in flight.
    if (accessToken === usedToken) await refreshSession();
    return send<T>(path, method, body);
  }
}

export async function signIn(path: "/auth/login" | "/auth/register", input: unknown) {
  await withCookieLock(async () => setSession(await send<Session>(path, "POST", input)));
}

export async function signOut() {
  await withCookieLock(async () => {
    await send("/auth/logout", "POST");
    setSession(null);
  });
}
