import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router";
import { type Court, type NewBooking, type Slot, api } from "../api";
import { useAuth } from "../auth";
import { Button, Empty, ErrorNote, Loading, buttonClass, inputClass } from "../components/ui";
import { addDays, cairoDate, currentWorkingDate, formatDay, formatPrice, formatTime, freeHoursFrom } from "../format";
import { useCourtEvents } from "../useCourtEvents";

export function CourtPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const { data, error, isPending } = useQuery({
    queryKey: ["courts", "detail", id],
    queryFn: () => api<{ court: Court }>(`/courts/${id}`),
  });

  if (isPending) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  const { court } = data;
  const firstDate = currentWorkingDate(court);
  const date = params.get("date") || firstDate;

  return (
    <>
      <h1 className="break-words">{court.name}</h1>
      <p className="mt-1 text-soft">
        {court.city} · {formatPrice(court.pricePerHour)} per hour
      </p>
      <div className="my-6 max-w-56">
        <label htmlFor="date" className="mb-1 block font-medium">
          Date
        </label>
        <input
          id="date"
          type="date"
          value={date}
          min={firstDate}
          max={addDays(cairoDate(new Date()), 30)}
          onChange={(e) => e.target.value && setParams({ date: e.target.value }, { replace: true })}
          className={inputClass}
        />
      </div>
      {/* The key starts a new day with nothing selected. */}
      <SlotPicker key={date} court={court} date={date} />
    </>
  );
}

function SlotPicker({ court, date }: { court: Court; date: string }) {
  const { user } = useAuth();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const [hours, setHours] = useState(1);
  useCourtEvents(court.id);

  const { data, error, isPending } = useQuery({
    queryKey: ["slots", court.id, date],
    queryFn: () => api<{ slots: Slot[] }>(`/courts/${court.id}/slots?date=${date}`),
    refetchInterval: 30_000,
  });

  const book = useMutation({
    mutationFn: (input: { startsAt: string; hours: number }) =>
      api<NewBooking>("/bookings", "POST", { courtId: court.id, ...input }),
    onSuccess: ({ checkoutUrl }) => {
      if (checkoutUrl) window.location.assign(checkoutUrl);
    },
    // On failure too: someone else may have just taken the slot.
    onSettled: () => {
      setSelected(null);
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: ["slots", court.id] }),
        queryClient.invalidateQueries({ queryKey: ["bookings"] }),
      ]);
    },
  });

  if (isPending) return <Loading />;
  if (error) return <ErrorNote error={error} />;

  const { slots } = data;
  // Worked out from fresh data, so a slot that gets taken deselects itself.
  const index = slots.findIndex((slot) => slot.available && slot.startsAt === selected);
  const maxHours = index < 0 ? 0 : freeHoursFrom(slots, index);
  const chosenHours = Math.min(hours, maxHours);
  const start = slots[index];
  const end = slots[index + chosenHours - 1];

  function select(startsAt: string) {
    book.reset();
    setSelected(startsAt);
    setHours(1);
  }

  return (
    <>
      {!slots.some((slot) => slot.available) && <Empty>Nothing free on this day. Try another date.</Empty>}
      <ul aria-label="Time slots" className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {slots.map((slot, i) => {
          const isChosen = i >= index && i < index + chosenHours;
          const nextDay = cairoDate(new Date(slot.startsAt)) > date;
          return (
            <li key={slot.startsAt}>
              <button
                type="button"
                disabled={!slot.available}
                aria-pressed={isChosen}
                onClick={() => select(slot.startsAt)}
                className={`w-full rounded-lg border px-3 py-3 text-center ${
                  isChosen
                    ? "border-pitch bg-pitch text-white"
                    : slot.available
                      ? "border-line bg-white hover:border-pitch"
                      : "border-transparent bg-line/40 text-soft line-through"
                }`}
              >
                {formatTime(slot.startsAt)}
                {nextDay && <span className="block text-sm">{formatDay(slot.startsAt)}</span>}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="mt-6 space-y-4">
        <ErrorNote error={book.error} />
        {book.data?.checkoutUrl && <p role="status">Taking you to the payment page…</p>}
        {book.data && !book.data.checkoutUrl && (
          <p role="status" className="rounded-lg bg-pitch-pale px-4 py-3">
            Booked for {formatDay(book.data.booking.startsAt)}, {formatTime(book.data.booking.startsAt)} to{" "}
            {formatTime(book.data.booking.endsAt)}. You pay at the court.{" "}
            <Link to="/bookings" className="font-medium text-pitch underline">
              See my bookings
            </Link>
          </p>
        )}
        {start && end && (
          <div className="flex flex-wrap items-end gap-5 rounded-xl border border-line bg-white p-5">
            <div>
              <label htmlFor="hours" className="mb-1 block font-medium">
                Duration
              </label>
              <select
                id="hours"
                value={chosenHours}
                onChange={(e) => setHours(Number(e.target.value))}
                className={inputClass}
              >
                {Array.from({ length: maxHours }, (_, i) => (
                  <option key={i} value={i + 1}>
                    {i === 0 ? "1 hour" : `${i + 1} hours`}
                  </option>
                ))}
              </select>
            </div>
            <p className="mr-auto">
              {formatTime(start.startsAt)} to {formatTime(end.endsAt)}
              <strong className="block text-xl">{formatPrice(court.pricePerHour * chosenHours)}</strong>
            </p>
            {!user && (
              <Link to="/login" state={{ from: location }} className={buttonClass()}>
                Log in to book
              </Link>
            )}
            {user?.role === "PLAYER" && (
              <Button
                disabled={book.isPending}
                onClick={() => book.mutate({ startsAt: start.startsAt, hours: chosenHours })}
              >
                {book.isPending ? "Booking…" : "Book now"}
              </Button>
            )}
            {user && user.role !== "PLAYER" && <p className="text-soft">Only player accounts can book.</p>}
          </div>
        )}
      </div>
    </>
  );
}
