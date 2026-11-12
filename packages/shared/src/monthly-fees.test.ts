import { expect, test } from "bun:test";
import { activeMonths, feeEngagement } from "./monthly-fees";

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
