import { expect, test } from "bun:test";
import { activeMonths, ANNUAL_PERIOD, duePeriods, feeEngagement, payablePeriods, periodLabel } from "./monthly-fees";

test("active months include a partial month and exclude cooperating periods", () => {
  const history = [
    { type: "active" as const, enrolledAt: "2025-03-15", leftAt: "2025-11-01" },
    { type: "cooperating" as const, enrolledAt: "2025-11-01", leftAt: null },
  ];
  expect(activeMonths(history, 2025)).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
  expect(activeMonths(history, 2026)).toEqual([]);
});

test("someone who left on the 1st owes nothing that month", () => {
  expect(activeMonths([{ type: "active", enrolledAt: "2024-01-01", leftAt: "2025-02-01" }], 2025)).toEqual([1]);
});

test("engagement bands follow the 2025 report", () => {
  expect(feeEngagement(12, 12)).toBe("full");
  expect(feeEngagement(12, 6)).toBe("regular");
  expect(feeEngagement(12, 5)).toBe("partial");
  expect(feeEngagement(12, 0)).toBe("none");
  expect(feeEngagement(0, 0)).toBeNull();
});

test("payable and due periods follow the year's fee model", () => {
  const active = [3, 4, 5];
  expect(payablePeriods("monthly", active)).toEqual([3, 4, 5]);
  expect(duePeriods("monthly", active, 4)).toEqual([3, 4]);
  expect(payablePeriods("annual", active)).toEqual([ANNUAL_PERIOD]);
  expect(duePeriods("annual", active, 2)).toEqual([]);
  expect(duePeriods("annual", active, 3)).toEqual([ANNUAL_PERIOD]);
  expect(payablePeriods("annual", [])).toEqual([]);
  expect(payablePeriods("none", active)).toEqual([]);
  expect(periodLabel(ANNUAL_PERIOD)).toBe("anuidade");
  expect(periodLabel(3)).toBe("mar");
});
