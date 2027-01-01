import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { type Court, api } from "../api";
import { Button, Empty, ErrorNote, Loading, inputClass } from "../components/ui";
import { formatClock, formatPrice } from "../format";

type CourtList = { courts: Court[]; page: number; totalPages: number };

export function CourtsPage() {
  // Filters live in the URL, so a search can be shared and Back works.
  const [params, setParams] = useSearchParams();
  const city = params.get("city") ?? "";
  const page = Number(params.get("page")) || 1;

  const query = new URLSearchParams({ page: String(page), ...(city && { city }) });
  const { data, error, isPending } = useQuery({
    queryKey: ["courts", "list", city, page],
    queryFn: () => api<CourtList>(`/courts?${query}`),
    placeholderData: keepPreviousData,
  });
  const goTo = (next: number) => setParams({ ...(city && { city }), page: String(next) });

  return (
    <>
      <h1>Find a court</h1>
      <form
        key={city}
        role="search"
        className="my-6 flex max-w-md gap-2"
        action={(form) => {
          const value = String(form.get("city")).trim();
          setParams(value ? { city: value } : {});
        }}
      >
        <input name="city" defaultValue={city} aria-label="City" placeholder="City, e.g. Cairo" className={inputClass} />
        <Button type="submit">Search</Button>
      </form>

      <ErrorNote error={error} />
      {isPending && <Loading />}
      {data?.courts.length === 0 && (
        <Empty>{city ? `No courts in ${city} yet. Try another city.` : "No courts listed yet."}</Empty>
      )}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data?.courts.map((court) => (
          <li key={court.id}>
            <Link
              to={`/courts/${court.id}`}
              className="block h-full rounded-xl border border-line bg-white p-5 hover:border-pitch"
            >
              <h2 className="break-words">{court.name}</h2>
              <p className="text-soft">{court.city}</p>
              <p className="mt-4 font-semibold">{formatPrice(court.pricePerHour)} / hour</p>
              <p className="text-soft">
                Open {formatClock(court.opensAt)} to {formatClock(court.closesAt)}
              </p>
            </Link>
          </li>
        ))}
      </ul>
      {data && data.totalPages > 1 && (
        <div className="mt-8 flex items-center gap-4">
          <Button kind="secondary" disabled={page <= 1} onClick={() => goTo(page - 1)}>
            Previous
          </Button>
          <span>
            Page {page} of {data.totalPages}
          </span>
          <Button kind="secondary" disabled={page >= data.totalPages} onClick={() => goTo(page + 1)}>
            Next
          </Button>
        </div>
      )}
    </>
  );
}
