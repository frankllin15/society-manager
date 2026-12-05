import { expect, test } from "bun:test";
import {
  ANNUAL_PERIOD,
  activeMonths,
  duePeriods,
  feeEngagement,
  feeYear,
  payablePeriods,
  periodLabel,
  suggestedFee,
} from "./contributions";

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

test("each month of the Mensalidade is paid, not owed, overdue from its first day, or upcoming", () => {
  // Ativa de março a agosto; pagou março e outubro (pagamento fora dos meses devidos continua aparecendo como pago).
  const y = feeYear({
    model: "monthly",
    activeMonths: [3, 4, 5, 6, 7, 8],
    paid: { 3: "e1", 10: "e2" },
    cutoffMonth: 5,
  });
  const states = Object.fromEntries(y.periods.map((p) => [p.period, p.state]));
  expect(states).toMatchObject({
    1: "not_member",
    3: "paid",
    4: "overdue",
    5: "overdue",
    6: "upcoming",
    9: "not_member",
    10: "paid",
  });
  expect(y.periods.find((p) => p.period === 3)!.entryId).toBe("e1");
  expect(y.open).toEqual([4, 5, 6, 7, 8]);
  expect(y).toMatchObject({ due: 3, paidDue: 1, engagement: "partial" });
});

test("the Anuidade is one Período, overdue from the first active month", () => {
  expect(feeYear({ model: "annual", activeMonths: [6, 7], paid: {}, cutoffMonth: 5 }).periods).toEqual([
    { period: ANNUAL_PERIOD, state: "upcoming", entryId: null },
  ]);
  const late = feeYear({ model: "annual", activeMonths: [6, 7], paid: {}, cutoffMonth: 6 });
  expect(late.periods[0]!.state).toBe("overdue");
  expect(late).toMatchObject({ open: [ANNUAL_PERIOD], due: 1, paidDue: 0, engagement: "none" });
});

test("a future year has nothing overdue, and a year without Contribuição has no Períodos", () => {
  const future = feeYear({ model: "monthly", activeMonths: [1, 2], paid: {}, cutoffMonth: 0 });
  expect(future.periods.filter((p) => p.state === "overdue")).toEqual([]);
  expect(future.engagement).toBeNull();
  expect(feeYear({ model: "none", activeMonths: [1, 2], paid: {}, cutoffMonth: 12 }).periods).toEqual([]);
});

test("period labels with and without the year; suggested amount", () => {
  expect([periodLabel(1, 2026), periodLabel(ANNUAL_PERIOD, 2026)]).toEqual(["jan/2026", "anuidade 2026"]);
  expect(suggestedFee(1_000, 3, 2)).toBe(6_000);
  expect(suggestedFee(null, 3, 2)).toBe(0);
});
