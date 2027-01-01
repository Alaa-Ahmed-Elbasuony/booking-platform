import { expect, it } from "vitest";
import * as f from "./format";

it("reads closing at or before opening as the next day", () => {
  expect(f.toCourtHours("10:00", "02:00")).toEqual({ opensAt: 600, closesAt: 1560 });
  expect(f.toCourtHours("08:30", "23:00")).toEqual({ opensAt: 510, closesAt: 1380 });
  expect(f.toCourtHours("00:00", "00:00")).toEqual({ opensAt: 0, closesAt: 1440 });
  expect(f.minutesToClock(1560)).toBe("02:00");
});

it("keeps the working day going after midnight", () => {
  const oneAm = new Date("2027-01-09T23:00:00Z"); // 1am on the 10th in Cairo
  expect(f.currentWorkingDate({ closesAt: 1560 }, oneAm)).toBe("2027-01-09");
  expect(f.currentWorkingDate({ closesAt: 1380 }, oneAm)).toBe("2027-01-10");
  expect(f.currentWorkingDate({ closesAt: 1560 }, new Date("2027-01-10T00:00:00Z"))).toBe("2027-01-10");
});

it("shows Cairo time and Egyptian pounds", () => {
  expect(f.formatTime("2027-01-10T15:00:00Z")).toBe("5:00 pm");
  expect(f.formatPrice(25050)).toBe("250.50 EGP");
  expect(f.formatPrice(25000)).toBe("250 EGP");
  expect([0, 750, 1560].map(f.formatClock)).toEqual(["12:00 am", "12:30 pm", "2:00 am"]);
  expect(f.addDays("2027-02-28", 1)).toBe("2027-03-01");
});

it("splits a working day into parts", () => {
  const part = (iso: string) => f.partOfDay(iso, "2027-01-10");
  expect(part("2027-01-10T09:00:00Z")).toBe("Morning"); // 11am in Cairo
  expect(part("2027-01-10T10:00:00Z")).toBe("Afternoon");
  expect(part("2027-01-10T15:00:00Z")).toBe("Evening");
  expect(part("2027-01-10T22:00:00Z")).toBe("After midnight");
  expect(f.dayParts("2027-01-10")).toEqual({ weekday: "Sun", day: "10", month: "Jan" });
});

it("counts consecutive free hours", () => {
  const slots = [true, true, false, true, true, true, true].map((available) => ({
    startsAt: "",
    endsAt: "",
    available,
  }));
  expect([0, 1, 2, 3, 6].map((i) => f.freeHoursFrom(slots, i))).toEqual([2, 1, 0, 3, 1]);
});
