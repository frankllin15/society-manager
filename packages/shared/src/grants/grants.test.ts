import { expect, test } from "bun:test";
import { grantExecution } from "./grants";

test("2025 report: R$ 3.000 approved, R$ 1.000 received, R$ 1.018,61 spent", () => {
  const g = grantExecution(300_000, [
    { direction: "in", category: "council_grant", amount: 100_000 },
    { direction: "out", category: "event_expense", amount: 38_900 },
    { direction: "out", category: "purchase", amount: 62_961 },
  ]);
  expect(g).toEqual({
    approved: 300_000,
    received: 100_000,
    spent: 101_861,
    returned: 0,
    toReceive: 200_000,
    balance: -1_861,
  });
});

test("money returned to the council is not counted as spent", () => {
  const g = grantExecution(100_000, [
    { direction: "in", category: "council_grant", amount: 100_000 },
    { direction: "out", category: "event_expense", amount: 4_105 },
    { direction: "out", category: "council_refund", amount: 95_895 },
  ]);
  expect(g).toMatchObject({ spent: 4_105, returned: 95_895, balance: 0, toReceive: 0 });
});
