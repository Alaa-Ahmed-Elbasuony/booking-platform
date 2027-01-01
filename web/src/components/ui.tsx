import { type ComponentProps, type ReactNode, useEffect, useState } from "react";
import { ApiError } from "../api";

const styles = {
  primary: "bg-pitch text-white hover:bg-pitch-dark",
  secondary: "border border-line bg-white hover:border-pitch",
  danger: "border border-line bg-white text-danger hover:border-danger",
};

export const buttonClass = (kind: keyof typeof styles = "primary") =>
  `inline-block rounded-lg px-4 py-2 font-medium disabled:opacity-60 ${styles[kind]}`;

export function Button({ kind, ...props }: ComponentProps<"button"> & { kind?: keyof typeof styles }) {
  return <button type="button" {...props} className={buttonClass(kind)} />;
}

export const inputClass = "w-full rounded-lg border border-line bg-white px-3 py-2";

type FieldProps = ComponentProps<"input"> & { label: string; name: string; hint?: string; error?: unknown };

/** Shows the server's message for this field under the input. */
export function Field({ label, hint, error, ...props }: FieldProps) {
  const problem = error instanceof ApiError ? error.fields[props.name]?.[0] : undefined;
  const noteId = `${props.name}-note`;
  return (
    <div>
      <label htmlFor={props.name} className="mb-1 block font-medium">
        {label}
      </label>
      <input
        id={props.name}
        required
        aria-invalid={Boolean(problem)}
        aria-describedby={problem || hint ? noteId : undefined}
        {...props}
        className={inputClass}
      />
      {(problem || hint) && (
        <p id={noteId} className={`mt-1 text-sm ${problem ? "text-danger" : "text-soft"}`}>
          {problem ?? hint}
        </p>
      )}
    </div>
  );
}

/** The free server sleeps when unused, so explain an unusually long wait. */
export function Loading() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <p role="status" className="py-10 text-soft">
      {slow ? "The server is waking up. This can take about a minute…" : "Loading…"}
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
  <p className="rounded-xl border border-dashed border-line px-6 py-10 text-center text-soft">{children}</p>
);
