import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { type Court, api } from "../api";
import { CourtCard } from "../components/CourtCard";
import { Pitch } from "../components/Pitch";
import { Button, Empty, ErrorNote, Loading, inputClass } from "../components/ui";
import { usePageMeta } from "../usePageMeta";

type CourtList = { courts: Court[]; page: number; totalPages: number };

export function CourtsPage() {
  // Filters live in the URL, so a search can be shared and Back works.
  const [params, setParams] = useSearchParams();
  const city = params.get("city") ?? "";
  const page = Number(params.get("page")) || 1;
  usePageMeta({
    title: city ? `Football courts in ${city} | Mal3ab` : "Mal3ab: book a football court in Egypt",
    // Anyone can put any city in the address, so only the full list is indexed.
    path: "/",
  });

  const query = new URLSearchParams({ page: String(page), ...(city && { city }) });
  const { data, error, isPending } = useQuery({
    queryKey: ["courts", "list", city, page],
    queryFn: () => api<CourtList>(`/courts?${query}`),
    placeholderData: keepPreviousData,
  });
  const goTo = (next: number) => setParams({ ...(city && { city }), page: String(next) });

  return (
    <>
      <div className="bleed page-grid relative mb-10 overflow-hidden bg-night text-white">
        <Pitch className="absolute inset-y-0 right-0 w-3/5 opacity-60 [mask-image:linear-gradient(to_right,transparent,#000_70%)] max-md:hidden" />
        <div className="relative py-12 sm:py-20">
          <h1 className="max-w-xl sm:text-6xl">Find a court and get the game on</h1>
          <p className="mt-4 max-w-md text-lg text-white/85">See which hours are free and book yours online.</p>
          <form
            key={city}
            role="search"
            className="mt-8 flex max-w-lg gap-2 rounded-xl bg-white p-2"
            action={(form) => {
              const value = String(form.get("city")).trim();
              setParams(value ? { city: value } : {});
            }}
          >
            <input
              name="city"
              defaultValue={city}
              aria-label="City"
              placeholder="City, e.g. Cairo"
              className={`${inputClass} border-transparent`}
            />
            <Button type="submit">Search</Button>
          </form>
        </div>
      </div>

      <ErrorNote error={error} />
      {isPending && <Loading />}
      {data?.courts.length === 0 && (
        <Empty>{city ? `No courts in ${city} yet. Try another city.` : "No courts listed yet."}</Empty>
      )}
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {data?.courts.map((court) => (
          <li key={court.id}>
            <CourtCard court={court} to={`/courts/${court.id}`} />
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
