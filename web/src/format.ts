import type { Court, Slot } from "./api";

// Courts are in Egypt, so show Cairo time even to someone travelling.
const timeZone = "Africa/Cairo";

const timeFormat = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "numeric", minute: "2-digit", hour12: true });
const dayFormat = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short" });
const isoDayFormat = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
const clockFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const priceFormat = new Intl.NumberFormat("en-EG", {
  minimumFractionDigits: 2,
  trailingZeroDisplay: "stripIfInteger",
});

export const formatTime = (iso: string) => timeFormat.format(new Date(iso));
export const formatDay = (iso: string) => dayFormat.format(new Date(iso));
/** The pieces of a "YYYY-MM-DD" day, for calendar-like layouts. */
export function dayParts(date: string) {
  const parts = dayFormat.formatToParts(new Date(`${date}T12:00:00Z`));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { weekday: part("weekday"), day: part("day"), month: part("month") };
}

/** Groups the slots of a working day, which may run past midnight. */
export function partOfDay(iso: string, workingDate: string): string {
  const start = new Date(iso);
  if (cairoDate(start) > workingDate) return "After midnight";
  const minutes = clockToMinutes(clockFormat.format(start));
  if (minutes < 12 * 60) return "Morning";
  return minutes < 17 * 60 ? "Afternoon" : "Evening";
}

export const formatPrice = (piastres: number) => `${priceFormat.format(piastres / 100)} EGP`;
export const cairoDate = (moment: Date) => isoDayFormat.format(moment);

export function addDays(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/** Minutes after midnight, possibly past 1440, to a "HH:MM" clock time. */
export function minutesToClock(minutes: number): string {
  const inDay = minutes % 1440;
  return [Math.floor(inDay / 60), inDay % 60].map((n) => String(n).padStart(2, "0")).join(":");
}

/** The same clock time for reading: 1560 becomes "2:00 am". */
export function formatClock(minutes: number): string {
  const hour = Math.floor(minutes / 60) % 24;
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
}

export function clockToMinutes(clock: string): number {
  const [hours = 0, minutes = 0] = clock.split(":").map(Number);
  return hours * 60 + minutes;
}

/** A closing time at or before opening means the court closes the next day. */
export function toCourtHours(opens: string, closes: string) {
  const opensAt = clockToMinutes(opens);
  const closing = clockToMinutes(closes);
  return { opensAt, closesAt: closing <= opensAt ? closing + 1440 : closing };
}

/** At 1am, a court that closes at 2am is still on yesterday's working day. */
export function currentWorkingDate(court: Pick<Court, "closesAt">, now = new Date()): string {
  const today = cairoDate(now);
  const stillOpen = clockToMinutes(clockFormat.format(now)) < court.closesAt - 1440;
  return stillOpen ? addDays(today, -1) : today;
}

/** How many free hours in a row start at this slot, up to the limit of 3. */
export function freeHoursFrom(slots: Slot[], index: number): number {
  let hours = 0;
  while (hours < 3 && slots[index + hours]?.available) hours++;
  return hours;
}
