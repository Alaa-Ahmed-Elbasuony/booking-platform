import { Link } from "react-router";
import type { Court } from "../api";
import { formatClock, formatPrice } from "../format";
import { Pitch } from "./Pitch";

export function CourtCard({ court, to }: { court: Court; to: string }) {
  return (
    <Link
      to={to}
      className="group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-white transition-colors hover:border-pitch"
    >
      <Pitch court={court} className="aspect-video" />
      <div className="flex grow flex-col p-5">
        <h2 className="break-words group-hover:text-pitch">{court.name}</h2>
        <p className="mb-4 text-soft">{court.city}</p>
        <p className="mt-auto text-lg font-bold">
          {formatPrice(court.pricePerHour)} <span className="text-base font-normal text-soft">per hour</span>
        </p>
        <p className="text-soft">
          Open {formatClock(court.opensAt)} to {formatClock(court.closesAt)}
        </p>
      </div>
    </Link>
  );
}
