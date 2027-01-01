import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { type MyBooking, api } from "../api";
import { BookingRow } from "../components/BookingRow";
import { Empty, ErrorNote, Loading, Notice, PageHead } from "../components/ui";
import { usePageMeta } from "../usePageMeta";

export function MyBookingsPage() {
  usePageMeta({ title: "My bookings | Mal3ab" });
  // Stripe sends the player back here, often before its webhook reaches us.
  const justPaid = useSearchParams()[0].has("paid");
  const { data, error, isPending } = useQuery({
    queryKey: ["bookings", "mine"],
    queryFn: () => api<{ bookings: MyBooking[] }>("/bookings"),
    refetchInterval: ({ state }) => (state.data?.bookings.some((b) => b.status === "PENDING") ? 3000 : false),
  });
  const confirming = justPaid && data?.bookings.some((b) => b.status === "PENDING");

  return (
    <>
      <PageHead title="My bookings" />
      <ErrorNote error={error} />
      {isPending && <Loading />}
      {confirming && (
        <div className="mb-4">
          <Notice>Thanks! We are confirming your payment.</Notice>
        </div>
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
