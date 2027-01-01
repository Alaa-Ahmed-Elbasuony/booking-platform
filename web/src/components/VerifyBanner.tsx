import { useMutation } from "@tanstack/react-query";
import { api } from "../api";
import { useAuth } from "../auth";
import { ErrorNote } from "./ui";

/** Reminds a new user to open the link we sent, on every page until they do. */
export function VerifyBanner() {
  const { user } = useAuth();
  const resend = useMutation({ mutationFn: () => api("/auth/send-verification", "POST") });
  if (!user?.needsVerification) return null;

  return (
    <div className="bleed page-grid bg-pitch-pale py-3">
      <div className="space-y-2">
        <p role="status" className="break-words">
          {resend.isSuccess ? "Check your inbox and spam folder. " : "Confirm your email. "}
          We sent a link to <strong>{user.email}</strong>.{" "}
          {!resend.isSuccess && (
            <button
              type="button"
              disabled={resend.isPending}
              onClick={() => resend.mutate()}
              className="font-medium text-pitch underline"
            >
              Send it again
            </button>
          )}
        </p>
        <ErrorNote error={resend.error} />
      </div>
    </div>
  );
}
