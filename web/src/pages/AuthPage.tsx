import { useMutation } from "@tanstack/react-query";
import type { FormEvent } from "react";
import { Link, type Location, Navigate, useLocation } from "react-router";
import { signIn } from "../api";
import { useAuth } from "../auth";
import { Pitch } from "../components/Pitch";
import { Button, ErrorNote, Field } from "../components/ui";

const choiceClass =
  "flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-2.5 hover:border-pitch has-checked:border-pitch has-checked:bg-pitch-pale";

export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const isNew = mode === "register";
  const { user } = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: Location } | null)?.from;
  const submit = useMutation({
    mutationFn: (input: unknown) => signIn(isNew ? "/auth/register" : "/auth/login", input),
  });

  // Back to the page that asked for a login, such as a chosen court and date.
  if (user) {
    const home = user.role === "OWNER" ? "/owner" : "/";
    return <Navigate to={from ? from.pathname + from.search : home} replace />;
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit.mutate(Object.fromEntries(new FormData(event.currentTarget)));
  }

  return (
    <div className="bleed -mb-16 grid min-h-[calc(100dvh-4.5rem)] bg-white md:grid-cols-2">
      <Pitch className="max-md:hidden" />
      <div className="mx-auto w-full max-w-md px-5 py-10 sm:py-16">
        <h1>{isNew ? "Create an account" : "Log in"}</h1>
        <form onSubmit={onSubmit} className="my-6 space-y-4">
          {isNew && (
            <>
              <fieldset>
                <legend className="mb-1 font-medium">I want to</legend>
                <div className="grid grid-cols-2 gap-2">
                  <label className={choiceClass}>
                    <input type="radio" name="role" value="PLAYER" defaultChecked className="accent-pitch" /> Book
                    courts
                  </label>
                  <label className={choiceClass}>
                    <input type="radio" name="role" value="OWNER" className="accent-pitch" /> List my courts
                  </label>
                </div>
              </fieldset>
              <Field label="Name" name="name" autoComplete="name" minLength={2} maxLength={80} error={submit.error} />
            </>
          )}
          <Field label="Email" name="email" type="email" autoComplete="email" error={submit.error} />
          <Field
            label="Password"
            name="password"
            type="password"
            autoComplete={isNew ? "new-password" : "current-password"}
            minLength={isNew ? 8 : undefined}
            maxLength={128}
            hint={isNew ? "At least 8 characters" : undefined}
            error={submit.error}
          />
          <ErrorNote error={submit.error} />
          <Button type="submit" disabled={submit.isPending}>
            {isNew ? "Create account" : "Log in"}
          </Button>
        </form>
        {!isNew && import.meta.env.VITE_DEMO === "true" && (
          <div className="mb-6 rounded-xl bg-mist p-4">
            <p className="mb-3 font-medium">Just looking? Try a demo account</p>
            <div className="flex gap-2">
              {["player", "owner"].map((role) => (
                <Button
                  key={role}
                  kind="secondary"
                  disabled={submit.isPending}
                  onClick={() => submit.mutate({ email: `${role}@demo.example`, password: "demo-password" })}
                >
                  Demo {role}
                </Button>
              ))}
            </div>
          </div>
        )}
        <p className="text-soft">
          {isNew ? "Already have an account? " : "New here? "}
          <Link to={isNew ? "/login" : "/register"} state={location.state} className="text-pitch underline">
            {isNew ? "Log in" : "Create an account"}
          </Link>
        </p>
      </div>
    </div>
  );
}
