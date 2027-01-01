import type { Court } from "../api";

// Mowing patterns, as on real grass. Each court always gets the same one.
const light = "rgb(255 255 255 / 0.09)";
const mowing = [
  `repeating-linear-gradient(90deg, ${light} 0 10%, transparent 10% 20%)`,
  `repeating-linear-gradient(45deg, ${light} 0 22px, transparent 22px 44px)`,
  `repeating-linear-gradient(90deg, ${light} 0 10%, transparent 10% 20%), repeating-linear-gradient(0deg, ${light} 0 20%, transparent 20% 40%)`,
  `repeating-radial-gradient(circle at center, ${light} 0 20px, transparent 20px 40px)`,
];
const turf = ["#14704b", "#1b7d3f", "#0f6a5b"];

function patternFor(id: string) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return {
    backgroundColor: turf[hash % turf.length],
    backgroundImage: mowing[(hash >>> 4) % mowing.length],
  };
}

/** A football court seen from above. Decoration only. */
export function Pitch({ court, className = "" }: { court?: Pick<Court, "id">; className?: string }) {
  return (
    <div aria-hidden="true" className={`overflow-hidden ${className}`} style={patternFor(court?.id ?? "")}>
      <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" className="size-full">
        <g fill="none" stroke="#fff" strokeOpacity="0.85" strokeWidth="2">
          <rect x="20" y="20" width="280" height="140" />
          <path d="M160 20v140M20 55a35 35 0 0 1 0 70M300 55a35 35 0 0 0 0 70M20 76H11v28h9M300 76h9v28h-9" />
          <circle cx="160" cy="90" r="24" />
        </g>
        <g fill="#fff" fillOpacity="0.85">
          <circle cx="160" cy="90" r="3" />
          <circle cx="72" cy="90" r="2" />
          <circle cx="248" cy="90" r="2" />
        </g>
      </svg>
    </div>
  );
}
