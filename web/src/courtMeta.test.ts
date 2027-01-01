import { expect, it } from "vitest";
import { courtMeta } from "./courtMeta";

it("describes a court that closes after midnight", () => {
  const court = { id: "1", ownerId: "2", name: "Nile Arena", city: "Cairo", pricePerHour: 40000, opensAt: 600, closesAt: 1560 };
  const { title, path, data } = courtMeta(court);
  expect(title).toBe("Nile Arena, football court in Cairo | Mal3ab");
  expect(path).toBe("/courts/1");
  expect(data.openingHoursSpecification).toMatchObject({ opens: "10:00", closes: "02:00" });
});
