import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { type MyBooking, api } from "../api";
import { BookingRow } from "../components/BookingRow";
import { Empty, ErrorNote, Loading } from "../components/ui";

export function MyBookingsPage() {
  // Stripe sends the player back here, often before its webhook reaches us.
  const justPaid = useSearchParams()[0].has("paid");
  const { data, error, isPending } = useQuery({
    queryKey: ["bookings", "mine"],
    queryFn: () => api<{ bookings: MyBooking[] }>("/bookings"),
    refetchInterval: ({ state }) =>
      state.data?.bookings.some((b) => b.status === "PENDING") ? 3000 : false,
  });
  const confirming = justPaid && data?.bookings.some((b) => b.status === "PENDING");

  return (
    <>
      <h1 className="mb-6">My bookings</h1>
      <ErrorNote error={error} />
      {isPending && <Loading />}
      {confirming && (
        <p role="status" className="mb-4 rounded-lg bg-pitch-pale px-4 py-3">
          Thanks! We are confirming your payment.
        </p>
      )}
      {data?.bookings.length === 0 && (
        <Empty>
          No bookings yet.{" "}
          <Link to="/" className="text-pitch underline">
            Find a court
          </Link>
        </Empty>
      )}
      <ul className="space-y-3">
        {data?.bookings.map((booking) => (
          <BookingRow key={booking.id} booking={booking} canPay={!justPaid}>
            <Link to={`/courts/${booking.court.id}`} className="hover:text-pitch">
              {booking.court.name}, {booking.court.city}
            </Link>
          </BookingRow>
        ))}
      </ul>
    </>
  );
}
