import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link, useLocation } from "react-router";
import { ApiError, api, refreshSession } from "../api";
import { AuthShell } from "../components/AuthShell";
import { Button, ErrorNote, Field, Notice, PasswordField, WakingNote } from "../components/ui";
import { usePageMeta } from "../usePageMeta";

const linkClass = "font-medium text-pitch underline";

/** Links from our emails keep the token after "#", which never reaches a server. */
const useLinkToken = () => new URLSearchParams(useLocation().hash.slice(1)).get("token") ?? "";

const isInvalidLink = (error: unknown) => error instanceof ApiError && error.code === "INVALID_LINK";

export function ForgotPasswordPage() {
  usePageMeta({ title: "Reset your password | Mal3ab" });
  const state = useLocation().state as { email?: string } | null;
  const [email, setEmail] = useState(state?.email ?? "");
  const ask = useMutation({ mutationFn: () => api("/auth/forgot-password", "POST", { email }) });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!ask.isPending) ask.mutate();
  }

  return (
    <AuthShell title="Reset your password">
      <div className="mt-6 space-y-5">
        {ask.isSuccess ? (
          // Says "if", because telling strangers who has an account is a leak.
          <Notice>
            If <strong className="break-words">{email}</strong> has an account, a link is on its way. It works for one
            hour. Check your spam folder too.
          </Notice>
        ) : (
          <form onSubmit={onSubmit} className="space-y-5">
            <Field
              label="Email"
              name="email"
              type="email"
              autoComplete="email"
              autoFocus
              hint="We will send you a link to choose a new password"
              value={email}
              error={ask.error}
              onChange={(event) => setEmail(event.target.value)}
            />
            <ErrorNote error={ask.error} />
            <div className="grid gap-3">
              <Button type="submit" disabled={ask.isPending}>
                {ask.isPending ? "One moment…" : "Send the link"}
              </Button>
              {ask.isPending && <WakingNote />}
            </div>
          </form>
        )}
        <Link to="/login" state={{ email }} className={linkClass}>
          Back to log in
        </Link>
      </div>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  usePageMeta({ title: "Choose a new password | Mal3ab" });
  const token = useLinkToken();
  const [password, setPassword] = useState("");
  const reset = useMutation({
    mutationFn: async () => {
      await api("/auth/reset-password", "POST", { token, password });
      // The reset ended every session, including one open in this browser.
      await refreshSession().catch(() => {});
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!reset.isPending) reset.mutate();
  }

  return (
    <AuthShell title="Choose a new password">
      <div className="mt-6 space-y-5">
        {reset.isSuccess ? (
          <>
            <Notice>Your password is changed, and you are logged out on every device.</Notice>
            <Link to="/login" className={linkClass}>
              Log in with the new password
            </Link>
          </>
        ) : (
          <form onSubmit={onSubmit} className="space-y-5">
            <PasswordField
              label="New password"
              autoComplete="new-password"
              autoFocus
              minLength={8}
              hint="At least 8 characters"
              value={password}
              error={reset.error}
              onChange={(event) => setPassword(event.target.value)}
            />
            <ErrorNote error={reset.error} />
            {isInvalidLink(reset.error) && (
              <Link to="/forgot-password" className={`block ${linkClass}`}>
                Get a new link
              </Link>
            )}
            <div className="grid gap-3">
              <Button type="submit" disabled={reset.isPending}>
                {reset.isPending ? "One moment…" : "Change password"}
              </Button>
              {reset.isPending && <WakingNote />}
            </div>
          </form>
        )}
      </div>
    </AuthShell>
  );
}

export function VerifyEmailPage() {
  usePageMeta({ title: "Confirm your email | Mal3ab" });
  const token = useLinkToken();
  const confirm = useMutation({
    mutationFn: async () => {
      await api("/auth/verify-email", "POST", { token });
      // Brings the updated user, if this browser is logged in.
      await refreshSession().catch(() => {});
    },
  });

  return (
    <AuthShell title="Confirm your email">
      <div className="mt-6 space-y-5">
        {confirm.isSuccess ? (
          <>
            <Notice>Thanks, your email is confirmed.</Notice>
            <Link to="/" className={linkClass}>
              Browse courts
            </Link>
          </>
        ) : (
          <>
            {/* A button, because mail scanners open links and would use them up. */}
            <p className="text-soft">One tap and you are done.</p>
            <ErrorNote error={confirm.error} />
            <div className="grid gap-3">
              <Button disabled={confirm.isPending} onClick={() => confirm.mutate()}>
                {confirm.isPending ? "One moment…" : "Confirm my email"}
              </Button>
              {confirm.isPending && <WakingNote />}
            </div>
            {isInvalidLink(confirm.error) && (
              <p className="text-soft">Log in and use “Send it again” at the top of the page to get a new link.</p>
            )}
          </>
        )}
      </div>
    </AuthShell>
  );
}
