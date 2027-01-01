import type { ReactNode } from "react";
import { Pitch } from "./Pitch";

/** The split screen around every page about logging in. */
export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="bleed -mb-16 grid min-h-[calc(100dvh-4.5rem)] md:grid-cols-[2fr_3fr]">
      <Pitch className="max-md:hidden" />
      <div className="mx-auto w-full max-w-md px-5 py-8 sm:py-14">
        <h1>{title}</h1>
        {children}
      </div>
    </div>
  );
}
