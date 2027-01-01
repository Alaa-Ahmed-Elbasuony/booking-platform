import { useMutation } from "@tanstack/react-query";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { signOut } from "../api";
import { useAuth } from "../auth";
import { ErrorBoundary } from "./ErrorBoundary";
import { VerifyBanner } from "./VerifyBanner";
import { ErrorNote } from "./ui";

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `border-b-2 py-1 font-medium hover:border-bib ${isActive ? "border-bib" : "border-transparent"}`;

export function Layout() {
  const { user, ready } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const logout = useMutation({ mutationFn: signOut, onSuccess: () => navigate("/") });

  return (
    <>
      <header className="page-grid border-b border-white/15 bg-night text-white">
        <nav className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4 sm:gap-x-7">
          <Link to="/" className="mr-auto flex items-center gap-2 text-xl font-extrabold [font-stretch:115%]">
            <img src="/favicon.svg" alt="" className="size-7 max-sm:hidden" />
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
            <button
              type="button"
              onClick={() => logout.mutate()}
              className="font-medium text-white/80 hover:text-white"
            >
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
      <main className="page-grid pb-16">
        <VerifyBanner />
        <ErrorNote error={logout.error} />
        {/* The key lets the next page start fresh after a crash. */}
        <ErrorBoundary key={pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>
    </>
  );
}
