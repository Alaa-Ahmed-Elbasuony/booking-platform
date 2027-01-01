import { useMutation } from "@tanstack/react-query";
import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { signOut } from "../api";
import { useAuth } from "../auth";
import { ErrorNote } from "./ui";

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `py-1 font-medium hover:text-pitch ${isActive ? "text-pitch underline underline-offset-8" : ""}`;

export function Layout() {
  const { user, ready } = useAuth();
  const navigate = useNavigate();
  const logout = useMutation({ mutationFn: signOut, onSuccess: () => navigate("/") });

  return (
    <>
      <header className="border-b border-line bg-white">
        <nav className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4">
          <Link to="/" className="mr-auto text-xl font-bold text-pitch">
            Mal3ab
          </Link>
          <NavLink to="/" end className={linkClass}>
            Courts
          </NavLink>
          {user?.role === "PLAYER" && (
            <NavLink to="/bookings" className={linkClass}>
              My bookings
            </NavLink>
          )}
          {user?.role === "OWNER" && (
            <NavLink to="/owner" className={linkClass}>
              My courts
            </NavLink>
          )}
          {user && (
            <button type="button" onClick={() => logout.mutate()} className="font-medium text-soft hover:text-ink">
              Log out
            </button>
          )}
          {ready && !user && (
            <>
              <NavLink to="/login" className={linkClass}>
                Log in
              </NavLink>
              <NavLink to="/register" className={linkClass}>
                Sign up
              </NavLink>
            </>
          )}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-10">
        <ErrorNote error={logout.error} />
        <Outlet />
      </main>
    </>
  );
}
