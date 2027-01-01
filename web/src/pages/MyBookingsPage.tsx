import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { type MyBooking, api } from "../api";
import { BookingRow } from "../components/BookingRow";
import { Empty, ErrorNote, Loading } from "../components/ui";

export function MyBookingsPage() {
  const { data, error, isPending } = useQuery({
    queryKey: ["bookings", "mine"],
    queryFn: () => api<{ bookings: MyBooking[] }>("/bookings"),
  });

  return (
    <>
      <h1 className="mb-6">My bookings</h1>
      <ErrorNote error={error} />
      {isPending && <Loading />}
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
          <BookingRow key={booking.id} booking={booking}>
            <Link to={`/courts/${booking.court.id}`} className="hover:text-pitch">
              {booking.court.name}, {booking.court.city}
            </Link>
          </BookingRow>
        ))}
      </ul>
    </>
  );
}
