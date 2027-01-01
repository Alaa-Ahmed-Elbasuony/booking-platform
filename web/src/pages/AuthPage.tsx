import { useMutation } from "@tanstack/react-query";
import { type FormEvent, type ReactNode, useRef, useState } from "react";
import { Link, type Location, Navigate, useLocation } from "react-router";
import { ApiError, signIn } from "../api";
import { useAuth } from "../auth";
import { Pitch } from "../components/Pitch";
import { Button, ErrorNote, Field, WakingNote } from "../components/ui";
import { formatDay, formatTime } from "../format";

type PageState = { from?: Location; email?: string } | null;
type Values = { name: string; email: string; password: string };
type FieldName = keyof Values;

const MIN_PASSWORD = 8;

/** Friendly wording for the common mistakes. The server still has the last word. */
function findProblem(field: FieldName, values: Values, isNew: boolean): string | undefined {
  const value = values[field].trim();
  switch (field) {
    case "name":
      return value.length < 2 ? "Enter your name, at least 2 letters" : undefined;
    case "email":
      return /^\S+@\S+\.\S+$/.test(value) ? undefined : "Enter an email like name@example.com";
    case "password":
      if (!values.password) return "Enter your password";
      return isNew && values.password.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters` : undefined;
  }
}

const roles = [
  {
    value: "PLAYER",
    title: "I'm a player",
    text: "Find a court and book an hour",
    icon: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m12 8 3.8 2.8-1.5 4.4H9.7l-1.5-4.4zM12 8V3M15.8 10.8l4.8-1.6M14.3 15.2l3 4.1M9.7 15.2l-3 4.1M8.2 10.8 3.4 9.2" />
      </>
    ),
  },
  {
    value: "OWNER",
    title: "I own a court",
    text: "List it and manage its bookings",
    icon: (
      <>
        <rect x="2.5" y="5" width="19" height="14" rx="1" />
        <path d="M12 5v14M2.5 9.5h3v5h-3M21.5 9.5h-3v5h3" />
        <circle cx="12" cy="12" r="2.5" />
      </>
    ),
  },
];
const demos = [
  { name: "player", text: "Book a court" },
  { name: "owner", text: "Manage courts" },
];

export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const isNew = mode === "register";
  const { user } = useAuth();
  const state = useLocation().state as PageState;
  const from = state?.from;
  const form = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<Values>({ name: "", email: state?.email ?? "", password: "" });
  const [problems, setProblems] = useState<Partial<Record<FieldName, string>>>({});
  const [showPassword, setShowPassword] = useState(false);

  const fields: FieldName[] = isNew ? ["name", "email", "password"] : ["email", "password"];
  const focus = (field: FieldName) => form.current?.querySelector<HTMLInputElement>(`[name=${field}]`)?.focus();

  const submit = useMutation({
    mutationFn: (input: unknown) => signIn(isNew ? "/auth/register" : "/auth/login", input),
    onError: (error) => {
      if (!(error instanceof ApiError)) return;
      const rejected = fields.find((field) => error.fields[field]);
      if (rejected) focus(rejected);
      else if (error.code === "EMAIL_TAKEN") focus("email");
      else if (error.code === "INVALID_CREDENTIALS") focus("password");
    },
  });

  // Back to the page that asked for a login, such as a chosen court and time.
  if (user) {
    const home = user.role === "OWNER" ? "/owner" : "/";
    return <Navigate to={from ? from.pathname + from.search : home} replace />;
  }

  const emailTaken = submit.error instanceof ApiError && submit.error.code === "EMAIL_TAKEN";
  const chosenSlot = new URLSearchParams(from?.search).get("slot");
  const missing = MIN_PASSWORD - values.password.length;
  // Typed details survive a switch between the two pages, except the password.
  const switchState = { ...state, email: values.email };

  const fieldProps = (name: FieldName) => ({
    name,
    value: values[name],
    problem: problems[name],
    error: submit.error,
    onChange: (event: { target: HTMLInputElement }) => {
      setValues({ ...values, [name]: event.target.value });
      setProblems({ ...problems, [name]: undefined });
    },
    // An empty field is not a mistake yet; the person may just be passing by.
    onBlur: () => {
      if (values[name]) setProblems({ ...problems, [name]: findProblem(name, values, isNew) });
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submit.isPending) return;
    const found = Object.fromEntries(fields.map((field) => [field, findProblem(field, values, isNew)]));
    setProblems(found);
    const first = fields.find((field) => found[field]);
    if (first) {
      submit.reset();
      focus(first);
    } else submit.mutate(Object.fromEntries(new FormData(event.currentTarget)));
  }

  return (
    <div className="bleed -mb-16 grid min-h-[calc(100dvh-4.5rem)] md:grid-cols-[2fr_3fr]">
      <Pitch className="max-md:hidden" />
      <div className="mx-auto w-full max-w-md px-5 py-8 sm:py-14">
        <h1>{isNew ? "Create an account" : "Log in"}</h1>
        <p className="mt-2 text-soft">
          {isNew ? "Already have an account? " : "New here? "}
          <Link to={isNew ? "/login" : "/register"} state={switchState} className="font-medium text-pitch underline">
            {isNew ? "Log in" : "Create an account"}
          </Link>
        </p>

        {chosenSlot && (
          <p className="mt-6 rounded-lg bg-pitch-pale px-4 py-3">
            <strong className="block">
              {formatDay(chosenSlot)}, {formatTime(chosenSlot)}
            </strong>
            We will bring you back to this time. Others can still book it until you do.
          </p>
        )}

        <form ref={form} onSubmit={onSubmit} noValidate className="mt-6 space-y-5">
          {isNew && (
            <>
              {/* Someone in the middle of booking is a player, so do not ask. */}
              {chosenSlot ? <input type="hidden" name="role" value="PLAYER" /> : <RolePicker />}
              <Field label="Name" autoComplete="name" maxLength={80} {...fieldProps("name")} />
            </>
          )}
          <Field
            label="Email"
            type="email"
            autoComplete="email"
            autoFocus={!isNew && !values.email}
            {...fieldProps("email")}
            {...(emailTaken && { problem: "This email already has an account" })}
          />
          {emailTaken && (
            <Link to="/login" state={switchState} className="-mt-3 block font-medium text-pitch underline">
              Log in with this email
            </Link>
          )}
          <Field
            label="Password"
            type={showPassword ? "text" : "password"}
            autoComplete={isNew ? "new-password" : "current-password"}
            autoCapitalize="none"
            spellCheck={false}
            maxLength={128}
            autoFocus={!isNew && Boolean(state?.email)}
            hint={isNew ? passwordHint(values.password.length, missing) : undefined}
            trailing={
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="rounded-md px-3 py-1.5 text-sm font-bold text-pitch hover:bg-pitch-pale"
              >
                {showPassword ? "Hide" : "Show"}
                <span className="sr-only"> password</span>
              </button>
            }
            {...fieldProps("password")}
          />
          {!emailTaken && <ErrorNote error={submit.error} />}
          <div className="grid gap-3">
            <Button type="submit" disabled={submit.isPending}>
              {submit.isPending ? "One moment…" : isNew ? "Create account" : "Log in"}
            </Button>
            {submit.isPending && <WakingNote />}
          </div>
        </form>

        {!isNew && import.meta.env.VITE_DEMO === "true" && (
          <section className="mt-8 border-t border-line pt-6">
            <h2 className="text-lg">Just looking?</h2>
            <p className="mb-3 text-soft">Open a demo account in one tap.</p>
            <div className="grid grid-cols-2 gap-2">
              {demos.map(({ name, text }) => (
                <Button
                  key={name}
                  kind="secondary"
                  disabled={submit.isPending}
                  onClick={() => submit.mutate({ email: `${name}@demo.example`, password: "demo-password" })}
                >
                  Demo {name}
                  <span className="block text-sm font-normal text-soft">{text}</span>
                </Button>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function RolePicker() {
  return (
    <fieldset>
      <legend className="mb-2 font-medium">Which one are you?</legend>
      <div className="space-y-2">
        {roles.map(({ value, title, text, icon }) => (
          <label
            key={value}
            className="group relative flex cursor-pointer items-center gap-4 rounded-lg border border-line p-3 transition-colors hover:border-pitch has-checked:border-pitch has-checked:bg-pitch-pale has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-pitch"
          >
            {/* A real radio covers the whole card, so the arrow keys work too. */}
            <input
              type="radio"
              name="role"
              value={value}
              defaultChecked={value === "PLAYER"}
              className="absolute inset-0 cursor-pointer appearance-none outline-none"
            />
            <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-mist text-pitch transition-colors group-has-checked:bg-pitch group-has-checked:text-white">
              <Icon className="size-6">{icon}</Icon>
            </span>
            <span className="grow">
              <strong className="block">{title}</strong>
              <span className="text-sm text-soft">{text}</span>
            </span>
            <Icon className="invisible size-6 shrink-0 text-pitch group-has-checked:visible">
              <path d="m5 12.5 4.5 4.5L19 7.5" strokeWidth="2.5" />
            </Icon>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const Icon = ({ className, children }: { className: string; children: ReactNode }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    {children}
  </svg>
);

function passwordHint(length: number, missing: number): string {
  if (length === 0) return `At least ${MIN_PASSWORD} characters`;
  return missing > 0 ? `${missing} more to go` : "Long enough";
}
