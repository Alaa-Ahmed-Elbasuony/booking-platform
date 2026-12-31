import { expect, it } from "vitest";
import { isSlotStart, slotsForDay } from "../src/courts/slots.js";

const court = { opensAt: 10 * 60, closesAt: 26 * 60 }; // 10am to 2am
const slots = (date: string, c = court) => slotsForDay(c, Temporal.PlainDate.from(date));

it("covers the working day in Cairo time, past midnight", () => {
  const day = slots("2027-01-10");
  expect(day).toHaveLength(16);
  expect(day[0]!.startsAt.toISOString()).toBe("2027-01-10T08:00:00.000Z"); // UTC+2 in winter
  expect(day.at(-1)!.endsAt.toISOString()).toBe("2027-01-11T00:00:00.000Z");
});

it("loses an hour when the clocks go forward and gains one when they go back", () => {
  expect(slots("2027-07-10")[0]!.startsAt.toISOString()).toBe("2027-07-10T07:00:00.000Z"); // UTC+3
  expect(slots("2027-04-29")).toHaveLength(15);
  expect(slots("2027-10-28")).toHaveLength(17);
});

it("drops a final slot shorter than an hour", () => {
  expect(slots("2027-01-10", { opensAt: 600, closesAt: 750 })).toHaveLength(2);
});

it("recognises real slot starts only", () => {
  expect(isSlotStart(court, new Date("2027-01-10T08:00:00Z"))).toBe(true);
  expect(isSlotStart(court, new Date("2027-01-10T23:00:00Z"))).toBe(true); // 1am, yesterday's day
  expect(isSlotStart(court, new Date("2027-01-10T08:30:00Z"))).toBe(false);
  expect(isSlotStart(court, new Date("2027-01-10T03:00:00Z"))).toBe(false); // 5am, closed
});
