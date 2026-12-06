import { expect, test } from "bun:test";
import { lastDay, meetingDates, nextOccurrence, occursOn } from "./recurrence";

// Culto jovem aos sábados, desde 10/01/2026, sem término: vale até o fim do ano.
const culto = { startDate: "2026-01-10", endDate: null, recurring: true };
const retiro = { startDate: "2026-02-14", endDate: "2026-02-17", recurring: false };

test("a recurring activity meets weekly on its weekday until the end of the year", () => {
  expect(lastDay(culto)).toBe("2026-12-31");
  expect(occursOn(culto, "2026-12-05")).toBe(true);
  expect(occursOn(culto, "2026-12-06")).toBe(false);
  expect(occursOn(culto, "2027-01-02")).toBe(false);
  expect(meetingDates(culto, "2026-01-31")).toEqual(["2026-01-10", "2026-01-17", "2026-01-24", "2026-01-31"]);
  expect(nextOccurrence(culto, "2026-12-06")).toBe("2026-12-12");
  expect(nextOccurrence(culto, "2026-12-12")).toBe("2026-12-12");
  expect(nextOccurrence(culto, "2026-12-27")).toBeNull();
});

test("a single activity happens from its start to its end", () => {
  expect(occursOn(retiro, "2026-02-16")).toBe(true);
  expect(meetingDates(retiro, "2026-12-31")).toEqual([]);
  expect(nextOccurrence(retiro, "2026-02-15")).toBe("2026-02-14");
  expect(nextOccurrence(retiro, "2026-02-18")).toBeNull();
});
