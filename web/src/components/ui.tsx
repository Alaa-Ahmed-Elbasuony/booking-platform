import { type ComponentProps, type ReactNode, useEffect, useState } from "react";
import { ApiError } from "../api";

const styles = {
  primary: "bg-bib text-ink hover:bg-bib-dark",
  secondary: "border border-line bg-white text-ink hover:border-pitch",
  danger: "border border-line bg-white text-danger hover:border-danger",
};

export const buttonClass = (kind: keyof typeof styles = "primary") =>
  `inline-block rounded-lg px-5 py-2.5 text-center font-bold transition-colors disabled:opacity-60 ${styles[kind]}`;

export function Button({ kind, ...props }: ComponentProps<"button"> & { kind?: keyof typeof styles }) {
  return <button type="button" {...props} className={buttonClass(kind)} />;
}

export const inputClass =
  "w-full rounded-lg border border-line bg-white px-3 py-2.5 text-ink placeholder:text-soft hover:border-pitch aria-invalid:border-danger";

type FieldProps = ComponentProps<"input"> & {
  label: string;
  name: string;
  hint?: string;
  error?: unknown;
  /** Found in the browser, so it wins over the server's older answer. */
  problem?: string;
  /** A small control inside the end of the input. */
  trailing?: ReactNode;
};

/** Shows what is wrong with this field right under the input. */
export function Field({ label, hint, error, problem: localProblem, trailing, ...props }: FieldProps) {
  const problem = localProblem ?? (error instanceof ApiError ? error.fields[props.name]?.[0] : undefined);
  const noteId = `${props.name}-note`;
  return (
    <div>
      <label htmlFor={props.name} className="mb-1 block font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          id={props.name}
          required
          aria-invalid={Boolean(problem)}
          aria-describedby={problem || hint ? noteId : undefined}
          {...props}
          className={`${inputClass} ${trailing ? "pr-20" : ""}`}
        />
        {trailing && <div className="absolute inset-y-0 right-1.5 flex items-center">{trailing}</div>}
      </div>
      {(problem || hint) && (
        <p id={noteId} className={`mt-1 text-sm ${problem ? "text-danger" : "text-soft"}`}>
          {problem ?? hint}
        </p>
      )}
    </div>
  );
}

export function PasswordField(props: Omit<FieldProps, "name" | "type" | "trailing">) {
  const [show, setShow] = useState(false);
  return (
    <Field
      autoCapitalize="none"
      spellCheck={false}
      maxLength={128}
      {...props}
      name="password"
      type={show ? "text" : "password"}
      trailing={
        <button
          type="button"
          onClick={() => setShow(!show)}
          className="rounded-md px-3 py-1.5 text-sm font-bold text-pitch hover:bg-pitch-pale"
        >
          {show ? "Hide" : "Show"}
          <span className="sr-only"> password</span>
        </button>
      }
    />
  );
}

/** The dark band that opens every page. */
export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="bleed page-grid mb-8 bg-night py-8 text-white sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <h1 className="break-words">{title}</h1>
        {children}
      </div>
    </div>
  );
}

export const Notice = ({ children }: { children: ReactNode }) => (
  <p role="status" className="rounded-lg bg-pitch-pale px-4 py-3">
    {children}
  </p>
);

/** The server sleeps when unused, so explain an unusually long wait. */
function useSlow() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(timer);
  }, []);
  return slow;
}

const waking = "The server is waking up. This can take a few seconds…";

/** Render it only while waiting: it stays empty until the wait gets long. */
export const WakingNote = () => (
  <p role="status" className="text-center text-sm text-soft">
    {useSlow() && waking}
  </p>
);

export function Loading() {
  const slow = useSlow();
  return (
    <p role="status" className="flex items-center gap-3 py-10 text-soft">
      <span className="size-5 rounded-full border-2 border-line border-t-pitch motion-safe:animate-spin" />
      {slow ? waking : "Loading…"}
    </p>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-lg border border-danger bg-white px-4 py-3 text-danger">
      {error instanceof ApiError ? error.message : "Something went wrong"}
    </p>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="rounded-xl bg-mist px-6 py-10 text-center text-soft">{children}</p>
);
