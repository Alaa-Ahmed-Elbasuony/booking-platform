import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { type Booking, api } from "../api";
import { formatDay, formatPrice, formatTime } from "../format";
import { Button, ErrorNote } from "./ui";

/** Used by players for their bookings and by owners for a court's bookings. */
export function BookingRow({ booking, children }: { booking: Booking; children: ReactNode }) {
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => api(`/bookings/${booking.id}/cancel`, "POST"),
    // Also after a failure: it usually means our copy is out of date.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["bookings"] }),
        queryClient.invalidateQueries({ queryKey: ["slots"] }),
      ]),
  });
  const active = booking.status === "CONFIRMED" || booking.status === "PENDING";
  const upcoming = new Date(booking.startsAt) > new Date();

  return (
    <li className="rounded-xl border border-line bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold">{children}</p>
          <p className="text-soft">
            {formatDay(booking.startsAt)}, {formatTime(booking.startsAt)} to {formatTime(booking.endsAt)}
            {" · "}
            {formatPrice(booking.totalPrice)}
          </p>
        </div>
        {active && upcoming ? (
          <Button
            kind="danger"
            disabled={cancel.isPending}
            onClick={() => window.confirm("Cancel this booking?") && cancel.mutate()}
          >
            Cancel booking
          </Button>
        ) : (
          <span className="text-soft">{active ? "Past" : "Cancelled"}</span>
        )}
      </div>
      {cancel.error && (
        <div className="mt-3">
          <ErrorNote error={cancel.error} />
        </div>
      )}
    </li>
  );
}
