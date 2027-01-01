import type { Court } from "./api";
import { formatClock, formatPrice } from "./format";

const DAY = 24 * 60;
const clock = (minutes: number) => {
  const m = minutes % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** How a court appears in search results. */
export function courtMeta(court: Court) {
  const { id, name, city, pricePerHour, opensAt, closesAt } = court;
  const path = `/courts/${id}`;
  return {
    title: `${name}, football court in ${city} | Mal3ab`,
    description: `Book ${name} in ${city} online. ${formatPrice(pricePerHour)} per hour, open ${formatClock(opensAt)} to ${formatClock(closesAt)}. See the free hours now.`,
    path,
    data: {
      "@type": "SportsActivityLocation",
      name,
      address: { "@type": "PostalAddress", addressLocality: city, addressCountry: "EG" },
      priceRange: `${formatPrice(pricePerHour)} per hour`,
      openingHoursSpecification: {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
        // Closing earlier than opening means after midnight, as schema.org expects.
        opens: clock(opensAt),
        closes: clock(closesAt),
      },
    },
  };
}
