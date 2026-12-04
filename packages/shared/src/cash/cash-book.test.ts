import { expect, test } from "bun:test";
import { runningBalances, summarize } from "./cash-book";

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
