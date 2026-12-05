import { describe, expect, test } from "bun:test";
import { cashPeriod, defaultEntryDate, financialSummary, runningBalances, summarize } from "./cash-book";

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
  const e = (date: string, direction: "in" | "out", amount: number, category: string, thirdParty = false) => ({
    date,
    direction,
    amount,
    category,
    thirdParty,
  });
  const s = financialSummary(19_640, [
    e("2026-02-10", "in", 16_520, "monthly_fee"),
    e("2026-02-28", "out", 40_000, "event_expense"),
    e("2026-03-01", "in", 447_302, "council_grant"),
    e("2026-03-05", "out", 5_000, "transfer_out"),
    e("2026-03-05", "in", 5_000, "transfer_in"),
    e("2026-09-14", "in", 20_000, "donation", true),
    e("2026-09-27", "out", 20_000, "third_party_payout", true),
  ]);
  expect(s).toMatchObject({
    opening: 19_640,
    income: 463_822,
    expense: 40_000,
    result: 423_822,
    thirdParty: { income: 20_000, expense: 20_000 },
  });
  expect(s.closing).toBe(19_640 + 463_822 - 40_000);
  expect(s.byCategory.map((c) => [c.direction, c.category, c.total])).toEqual([
    ["in", "council_grant", 447_302],
    ["in", "monthly_fee", 16_520],
    ["out", "event_expense", 40_000],
  ]);
  expect(s.byMonth[1]).toEqual({ month: 2, income: 16_520, expense: 40_000, result: -23_480 });
});

describe("cashPeriod", () => {
  const row = (date: string, direction: "in" | "out", amount: number, balance: number) => ({
    date,
    direction,
    amount,
    thirdParty: false,
    balance,
  });
  const book = {
    openingBalance: 10_000,
    rows: [
      row("2026-01-10", "in", 5_000, 15_000),
      row("2026-03-02", "out", 2_000, 13_000),
      row("2026-03-20", "in", 1_000, 14_000),
    ],
  };
  const none = new Set<number>();

  test("o Saldo anterior do mês é o da última linha antes dele; o final, o da última linha do mês", () => {
    const march = cashPeriod(book, none, { year: 2026, month: 3 }, "2026-12-04");
    expect(march.rows.map((r) => r.date)).toEqual(["2026-03-02", "2026-03-20"]);
    expect([march.opening, march.closing]).toEqual([15_000, 14_000]);
    expect(march.totals).toEqual({ income: 1_000, expense: 2_000, result: -1_000 });
  });

  test("mês vazio: o Saldo final é o anterior; antes da primeira linha, o Saldo inicial", () => {
    const feb = cashPeriod(book, none, { year: 2026, month: 2 }, "2026-12-04");
    expect([feb.rows.length, feb.opening, feb.closing]).toEqual([0, 15_000, 15_000]);
    expect(cashPeriod(book, none, { year: 2026, month: 1 }, "2026-12-04").opening).toBe(10_000);
  });

  test("ano todo parte do Saldo inicial; sem ele cadastrado, de zero", () => {
    const year = cashPeriod(book, none, { year: 2026, month: null }, "2026-12-04");
    expect([year.rows.length, year.opening, year.closing]).toEqual([3, 10_000, 14_000]);
    expect(cashPeriod({ ...book, openingBalance: null }, none, { year: 2026, month: null }, "2026-12-04").opening).toBe(
      0,
    );
  });

  test("mês fechado: as linhas dele travam e nada se lança nele", () => {
    const closed = new Set([3]);
    const march = cashPeriod(book, closed, { year: 2026, month: 3 }, "2026-12-04");
    expect(march.closed).toBe(true);
    expect([march.isLocked("2026-03-20"), march.isLocked("2026-01-10")]).toEqual([true, false]);
    expect(cashPeriod(book, closed, { year: 2026, month: null }, "2026-12-04").closed).toBe(false);
  });
});

test("defaultEntryDate: hoje se o período contém hoje; senão, o primeiro dia do período", () => {
  expect(defaultEntryDate({ year: 2026, month: 12 }, "2026-12-04")).toBe("2026-12-04");
  expect(defaultEntryDate({ year: 2026, month: null }, "2026-12-04")).toBe("2026-12-04");
  expect(defaultEntryDate({ year: 2026, month: 3 }, "2026-12-04")).toBe("2026-03-01");
  expect(defaultEntryDate({ year: 2025, month: null }, "2026-12-04")).toBe("2025-01-01");
  expect(defaultEntryDate({ year: 2025, month: 12 }, "2026-12-04")).toBe("2025-12-01");
});
