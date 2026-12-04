import { expect, test } from "bun:test";
import { financialSummary, runningBalances, summarize } from "./cash-book";

// Setembro de 2025: mensalidades, doações do LAE (terceiros) e o repasse delas ao LAE.
const september = [
  { date: "2025-09-01", direction: "in" as const, amount: 9_800, thirdParty: false },
  { date: "2025-09-14", direction: "in" as const, amount: 20_000, thirdParty: true },
  { date: "2025-09-27", direction: "out" as const, amount: 87_500, thirdParty: true },
];

test("running balance includes third-party money that passed through the account", () => {
  expect(runningBalances(100_000, september)).toEqual([109_800, 129_800, 42_300]);
});

test("transfers between accounts change no total and stay out of the result", () => {
  const deposit = [
    { date: "2025-10-05", direction: "out" as const, amount: 5_000, thirdParty: false, category: "transfer_out" },
    { date: "2025-10-05", direction: "in" as const, amount: 5_000, thirdParty: false, category: "transfer_in" },
  ];
  expect(runningBalances(10_000, deposit)).toEqual([5_000, 10_000]);
  expect(summarize(deposit)).toEqual({ income: 0, expense: 0, result: 0 });
});

test("summary leaves third-party money out of income, expense and result", () => {
  expect(summarize(september)).toEqual({ income: 9_800, expense: 0, result: 9_800 });
});

test("financial summary: categories and months without transfers, third-party money apart, closing with everything", () => {
  const e = (date: string, direction: "in" | "out", amount: number, category: string, thirdParty = false) => ({ date, direction, amount, category, thirdParty });
  const s = financialSummary(19_640, [
    e("2026-02-10", "in", 16_520, "monthly_fee"),
    e("2026-02-28", "out", 40_000, "event_expense"),
    e("2026-03-01", "in", 447_302, "council_grant"),
    e("2026-03-05", "out", 5_000, "transfer_out"),
    e("2026-03-05", "in", 5_000, "transfer_in"),
    e("2026-09-14", "in", 20_000, "donation", true),
    e("2026-09-27", "out", 20_000, "third_party_payout", true),
  ]);
  expect(s).toMatchObject({ opening: 19_640, income: 463_822, expense: 40_000, result: 423_822, thirdParty: { income: 20_000, expense: 20_000 } });
  expect(s.closing).toBe(19_640 + 463_822 - 40_000);
  expect(s.byCategory.map((c) => [c.direction, c.category, c.total])).toEqual([
    ["in", "council_grant", 447_302],
    ["in", "monthly_fee", 16_520],
    ["out", "event_expense", 40_000],
  ]);
  expect(s.byMonth[1]).toEqual({ month: 2, income: 16_520, expense: 40_000, result: -23_480 });
});
