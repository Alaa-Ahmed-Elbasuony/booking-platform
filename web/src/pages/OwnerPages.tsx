import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { type Court, type CourtBooking, type CourtInput, api } from "../api";
import { BookingRow } from "../components/BookingRow";
import { CourtCard } from "../components/CourtCard";
import { DayPicker } from "../components/DayPicker";
import { Button, Empty, ErrorNote, Field, Loading, PageHead, buttonClass } from "../components/ui";
import { currentWorkingDate, minutesToClock, toCourtHours } from "../format";
import { useCourtEvents } from "../useCourtEvents";
import { usePageMeta } from "../usePageMeta";

export function OwnerCourtsPage() {
  usePageMeta({ title: "My courts | Mal3ab" });
  const { data, error, isPending } = useQuery({
    queryKey: ["courts", "mine"],
    queryFn: () => api<{ courts: Court[] }>("/courts/mine"),
  });

  return (
    <>
      <PageHead title="My courts">
        <Link to="/owner/new" className={buttonClass()}>
          Add a court
        </Link>
      </PageHead>
      <ErrorNote error={error} />
      {isPending && <Loading />}
      {data?.courts.length === 0 && <Empty>Add your first court and players can start booking it.</Empty>}
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {data?.courts.map((court) => (
          <li key={court.id}>
            <CourtCard court={court} to={`/owner/courts/${court.id}`} />
          </li>
        ))}
      </ul>
    </>
  );
}

export function NewCourtPage() {
  usePageMeta({ title: "Add a court | Mal3ab" });
  const navigate = useNavigate();
  return (
    <>
      <PageHead title="Add a court" />
      <CourtForm
        submitLabel="Add court"
        save={(input) => api<{ court: Court }>("/courts", "POST", input)}
        onSaved={(court) => navigate(`/owner/courts/${court.id}`)}
      />
    </>
  );
}

export function OwnerCourtPage() {
  usePageMeta({ title: "Manage court | Mal3ab" });
  const { id } = useParams();
  const { data, error, isPending } = useQuery({
    queryKey: ["courts", "detail", id],
    queryFn: () => api<{ court: Court }>(`/courts/${id}`),
  });

  if (isPending) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  const { court } = data;

  return (
    <>
      <PageHead title={court.name}>
        <Link to={`/courts/${court.id}`} className="font-medium underline underline-offset-4 hover:text-bib">
          See it as a player
        </Link>
      </PageHead>
      <div className="grid gap-10 lg:grid-cols-[1fr_20rem]">
        <DayBookings court={court} />
        <section className="self-start rounded-xl bg-mist p-5 sm:p-6">
          <h2 className="mb-4">Court details</h2>
          <CourtForm
            court={court}
            submitLabel="Save changes"
            save={(input) => api<{ court: Court }>(`/courts/${court.id}`, "PATCH", input)}
          />
        </section>
      </div>
    </>
  );
}

function DayBookings({ court }: { court: Court }) {
  const [date, setDate] = useState(() => currentWorkingDate(court));
  useCourtEvents(court.id);
  const { data, error, isPending } = useQuery({
    queryKey: ["bookings", "court", court.id, date],
    queryFn: () => api<{ bookings: CourtBooking[] }>(`/courts/${court.id}/bookings?date=${date}`),
    refetchInterval: 30_000,
  });

  return (
    <section>
      <h2 className="mb-4">Bookings</h2>
      <div className="mb-6">
        <DayPicker label="Day" value={date} from={currentWorkingDate(court)} onChange={setDate} />
      </div>
      <ErrorNote error={error} />
      {isPending && <Loading />}
      {data?.bookings.length === 0 && <Empty>No bookings on this day.</Empty>}
      <ul className="space-y-3">
        {data?.bookings.map((booking) => (
          <BookingRow key={booking.id} booking={booking}>
            {booking.player.name}
          </BookingRow>
        ))}
      </ul>
    </section>
  );
}

type CourtFormProps = {
  court?: Court;
  submitLabel: string;
  save: (input: CourtInput) => Promise<{ court: Court }>;
  onSaved?: (court: Court) => void;
};

function CourtForm({ court, submitLabel, save, onSaved }: CourtFormProps) {
  const queryClient = useQueryClient();
  const submit = useMutation({
    mutationFn: save,
    onSuccess: async ({ court: saved }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["courts"] }),
        queryClient.invalidateQueries({ queryKey: ["slots", saved.id] }),
      ]);
      onSaved?.(saved);
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name));
    submit.mutate({
      name: text("name"),
      city: text("city"),
      // The API works in whole piastres. Rounding hides 19.99 * 100 = 1998.99….
      pricePerHour: Math.round(Number(text("pricePerHour")) * 100),
      ...toCourtHours(text("opensAt"), text("closesAt")),
    });
  }

  const { error } = submit;
  return (
    <form onSubmit={onSubmit} className="max-w-sm space-y-4">
      <Field label="Name" name="name" defaultValue={court?.name} minLength={2} maxLength={80} error={error} />
      <Field label="City" name="city" defaultValue={court?.city} minLength={2} maxLength={60} error={error} />
      <Field
        label="Price per hour (EGP)"
        name="pricePerHour"
        type="number"
        min={0}
        max={100_000}
        step="0.01"
        defaultValue={court && court.pricePerHour / 100}
        error={error}
      />
      <Field
        label="Opens at"
        name="opensAt"
        type="time"
        defaultValue={minutesToClock(court?.opensAt ?? 600)}
        error={error}
      />
      <Field
        label="Closes at"
        name="closesAt"
        type="time"
        defaultValue={minutesToClock(court?.closesAt ?? 1560)}
        hint="An earlier time than opening means the next day"
        error={error}
      />
      <ErrorNote error={error} />
      <Button type="submit" disabled={submit.isPending}>
        {submitLabel}
      </Button>
      {submit.isSuccess && (
        <p role="status" className="text-pitch">
          Saved
        </p>
      )}
    </form>
  );
}
