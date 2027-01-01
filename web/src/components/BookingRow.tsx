import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { type Booking, api } from "../api";
import { cairoDate, dayParts, formatPrice, formatTime } from "../format";
import { Button, ErrorNote } from "./ui";

type Props = { booking: Booking; children: ReactNode; canPay?: boolean };

function statusText({ status, refundedAt }: Booking): string {
  if (status === "CONFIRMED") return "Past";
  if (status === "PENDING") return "Waiting for payment";
  if (refundedAt) return "Cancelled, refunded";
  return status === "EXPIRED" ? "Not paid in time" : "Cancelled";
}

/** Used by players for their bookings and by owners for a court's bookings. */
export function BookingRow({ booking, children, canPay = false }: Props) {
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
  const pay = useMutation({
    mutationFn: () => api<{ checkoutUrl: string }>(`/bookings/${booking.id}/checkout`, "POST"),
    onSuccess: ({ checkoutUrl }) => window.location.assign(checkoutUrl),
    onError: () => queryClient.invalidateQueries({ queryKey: ["bookings"] }),
  });
  const active = booking.status === "CONFIRMED" || booking.status === "PENDING";
  const upcoming = new Date(booking.startsAt) > new Date();
  const current = active && upcoming;
  const { weekday, day, month } = dayParts(cairoDate(new Date(booking.startsAt)));

  return (
    <li className="flex overflow-hidden rounded-xl border border-line bg-white">
      {/* The stub of the ticket. Only bookings still to be played are green. */}
      <p
        className={`flex w-20 shrink-0 flex-col items-center justify-center border-r-2 border-dashed border-white py-4 leading-tight sm:w-24 ${
          current ? "bg-pitch text-white" : "bg-mist text-soft"
        }`}
      >
        {weekday} <strong className="text-3xl font-extrabold">{day}</strong> {month}
      </p>
      <div className="min-w-0 grow p-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-lg font-bold break-words">{children}</p>
            <p>
              {formatTime(booking.startsAt)} to {formatTime(booking.endsAt)}
            </p>
            <p className="text-soft">{formatPrice(booking.totalPrice)}</p>
            {current && booking.status === "PENDING" && (
              <p className="mt-1 font-medium">Held for 10 minutes, waiting for payment</p>
            )}
          </div>
          {current ? (
            <div className="flex flex-wrap gap-2">
              {canPay && booking.status === "PENDING" && (
                <Button disabled={pay.isPending} onClick={() => pay.mutate()}>
                  Pay now
                </Button>
              )}
              <Button
                kind="danger"
                disabled={cancel.isPending}
                onClick={() => window.confirm("Cancel this booking?") && cancel.mutate()}
              >
                Cancel booking
              </Button>
            </div>
          ) : (
            <span className="text-soft">{statusText(booking)}</span>
          )}
        </div>
        {(cancel.error ?? pay.error) && (
          <div className="mt-3">
            <ErrorNote error={cancel.error ?? pay.error} />
          </div>
        )}
      </div>
    </li>
  );
}
