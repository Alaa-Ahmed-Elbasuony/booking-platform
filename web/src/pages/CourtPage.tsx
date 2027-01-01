import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router";
import { type Court, type NewBooking, type Slot, api } from "../api";
import { useAuth } from "../auth";
import { DayPicker } from "../components/DayPicker";
import { Pitch } from "../components/Pitch";
import { Button, Empty, ErrorNote, Loading, Notice, buttonClass } from "../components/ui";
import {
  addDays,
  cairoDate,
  currentWorkingDate,
  formatClock,
  formatDay,
  formatPrice,
  formatTime,
  freeHoursFrom,
  partOfDay,
} from "../format";
import { courtMeta } from "../courtMeta";
import { useCourtEvents } from "../useCourtEvents";
import { usePageMeta } from "../usePageMeta";

export function CourtPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const { data, error, isPending } = useQuery({
    queryKey: ["courts", "detail", id],
    queryFn: () => api<{ court: Court }>(`/courts/${id}`),
  });
  usePageMeta(
    data
      ? courtMeta(data.court)
      : // Still loading is no reason to keep a crawler away. A missing court is.
        { title: "Court | Mal3ab", path: error ? undefined : `/courts/${id}` },
  );

  if (isPending) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  const { court } = data;
  const firstDate = currentWorkingDate(court);
  const date = params.get("date") || firstDate;

  return (
    <>
      <div className="bleed page-grid relative mb-8 overflow-hidden bg-night text-white">
        <Pitch
          court={court}
          className="absolute inset-y-0 right-0 w-1/2 [mask-image:linear-gradient(to_right,transparent,#000_60%)] max-md:hidden"
        />
        <div className="relative py-10 sm:py-14 md:max-w-[55%]">
          <h1 className="break-words sm:text-5xl">{court.name}</h1>
          <p className="mt-3 text-lg">{court.city}</p>
          <p className="mt-4 font-bold text-bib">{formatPrice(court.pricePerHour)} per hour</p>
          <p className="text-white/85">
            Open {formatClock(court.opensAt)} to {formatClock(court.closesAt)}
          </p>
        </div>
      </div>
      <DayPicker
        label="Date"
        value={date}
        from={firstDate}
        min={firstDate}
        max={addDays(cairoDate(new Date()), 30)}
        onChange={(next) => setParams({ date: next }, { replace: true })}
      />
      {/* The key starts a new day with nothing selected. */}
      <SlotPicker key={date} court={court} date={date} />
    </>
  );
}

function SlotPicker({ court, date }: { court: Court; date: string }) {
  const { user } = useAuth();
  const location = useLocation();
  const queryClient = useQueryClient();
  // A visitor who had to log in comes back with their choice in the URL.
  const [params] = useSearchParams();
  const [selected, setSelected] = useState(params.get("slot"));
  const [hours, setHours] = useState(() => [1, 2, 3].find((n) => String(n) === params.get("hours")) ?? 1);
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

  const choice = new URLSearchParams({ date, slot: selected ?? "", hours: String(chosenHours) });

  function select(startsAt: string) {
    book.reset();
    setSelected(startsAt);
    setHours(1);
  }

  const withPart = slots.map((slot, i) => ({ slot, i, part: partOfDay(slot.startsAt, date) }));
  const parts = [...new Set(withPart.map(({ part }) => part))];

  return (
    <div className="mt-10 gap-10 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-8">
        {!slots.some((slot) => slot.available) && <Empty>Nothing free on this day. Try another date.</Empty>}
        {parts.map((part) => {
          const entries = withPart.filter((entry) => entry.part === part);
          return (
            <section key={part}>
              <h2 className="mb-3 text-lg">
                {part}
                {part === "After midnight" && entries[0] && (
                  <span className="font-normal text-soft">, {formatDay(entries[0].slot.startsAt)}</span>
                )}
              </h2>
              <ul aria-label={`Time slots, ${part}`} className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {entries.map(({ slot, i }) => {
                  const isChosen = i >= index && i < index + chosenHours;
                  return (
                    <li key={slot.startsAt}>
                      <button
                        type="button"
                        disabled={!slot.available}
                        aria-pressed={isChosen}
                        onClick={() => select(slot.startsAt)}
                        className={`w-full rounded-lg border py-3 text-center font-medium ${
                          isChosen
                            ? "border-pitch bg-pitch text-white"
                            : slot.available
                              ? "border-line bg-white hover:border-pitch hover:bg-pitch-pale"
                              : "border-transparent bg-mist text-soft line-through"
                        }`}
                      >
                        {formatTime(slot.startsAt)}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      {/* Beside the slots on a wide screen, and stuck to the bottom on a phone. */}
      <div className="sticky bottom-3 mt-8 space-y-3 self-start lg:top-6 lg:bottom-auto lg:mt-0">
        {book.error && <ErrorNote error={book.error} />}
        {book.data?.checkoutUrl && <Notice>Taking you to the payment page…</Notice>}
        {book.data && !book.data.checkoutUrl && (
          <Notice>
            Booked for {formatDay(book.data.booking.startsAt)}, {formatTime(book.data.booking.startsAt)} to{" "}
            {formatTime(book.data.booking.endsAt)}. You pay at the court.{" "}
            <Link to="/bookings" className="font-medium text-pitch underline">
              See my bookings
            </Link>
          </Notice>
        )}
        {start && end ? (
          <div className="space-y-4 rounded-xl bg-night p-5 text-white shadow-lg">
            <div className="flex items-end justify-between gap-4 lg:block lg:space-y-4">
              <p>
                <span className="block text-white/85">{formatDay(start.startsAt)}</span>
                <span className="text-lg font-bold">
                  {formatTime(start.startsAt)} to {formatTime(end.endsAt)}
                </span>
              </p>
              <strong className="block text-2xl font-extrabold text-bib">
                {formatPrice(court.pricePerHour * chosenHours)}
              </strong>
            </div>
            <fieldset aria-label="Duration" className="flex gap-2">
              {Array.from({ length: maxHours }, (_, i) => i + 1).map((n) => (
                <label
                  key={n}
                  className="relative grow cursor-pointer rounded-lg border border-white/40 py-2 text-center hover:border-white has-checked:border-white has-checked:bg-white has-checked:font-bold has-checked:text-ink has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-bib"
                >
                  <input
                    type="radio"
                    name="hours"
                    checked={n === chosenHours}
                    onChange={() => setHours(n)}
                    className="absolute inset-0 cursor-pointer appearance-none outline-none"
                  />
                  {n === 1 ? "1 hour" : `${n} hours`}
                </label>
              ))}
            </fieldset>
            {!user && (
              <Link
                to="/login"
                state={{ from: { ...location, search: `?${choice}` } }}
                className={`${buttonClass()} w-full`}
              >
                Log in to book
              </Link>
            )}
            {user?.role === "PLAYER" && (
              <div className="grid">
                <Button
                  disabled={book.isPending}
                  onClick={() => book.mutate({ startsAt: start.startsAt, hours: chosenHours })}
                >
                  {book.isPending ? "Booking…" : "Book now"}
                </Button>
              </div>
            )}
            {user && user.role !== "PLAYER" && <p className="text-white/85">Only player accounts can book.</p>}
          </div>
        ) : (
          !book.data && (
            <p className="rounded-xl bg-mist p-5 text-soft max-lg:hidden">
              Choose a start time to see the price. You can book up to 3 hours in a row.
            </p>
          )
        )}
      </div>
    </div>
  );
}
