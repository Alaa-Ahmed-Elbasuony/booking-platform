import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, createContext, useContext, useEffect, useRef, useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { type Role, type User, refreshSession, subscribeToSession } from "./api";
import { Loading } from "./components/ui";

type Auth = { user: User | null; ready: boolean };
const AuthContext = createContext<Auth>({ user: null, ready: false });
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [auth, setAuth] = useState<Auth>({ user: null, ready: false });
  const userId = useRef<string | null>(null);

  useEffect(() => {
    subscribeToSession((session) => {
      const user = session?.user ?? null;
      // Never show one account's cached data to the next.
      if (userId.current !== null && userId.current !== user?.id) queryClient.clear();
      userId.current = user?.id ?? null;
      setAuth({ user, ready: true });
    });
    // After a reload the token in memory is gone; the cookie may bring it back.
    refreshSession().catch(() => setAuth((current) => ({ ...current, ready: true })));
  }, [queryClient]);

  return <AuthContext value={auth}>{children}</AuthContext>;
}

/** For convenience only. The server checks the role on every request. */
export function RequireRole({ role }: { role: Role }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <Loading />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return user.role === role ? <Outlet /> : <Navigate to="/" replace />;
}
