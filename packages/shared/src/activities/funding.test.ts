import { expect, test } from "bun:test";
import { activityFunding } from "./funding";

const e = (
  direction: "in" | "out",
  amount: number,
  category: string,
  grantId: string | null = null,
  thirdParty = false,
) => ({ direction, amount, category, grantId, thirdParty });

test("camp: grant pays the site, registrations pay part of the food, society cash covers the rest", () => {
  const f = activityFunding([
    e("in", 300_000, "council_grant", "g1"),
    e("in", 90_000, "registration"),
    e("out", 300_000, "event_expense", "g1"),
    e("out", 140_000, "purchase"),
  ]);
  expect(f).toEqual({
    expenses: 440_000,
    paidByGrant: 300_000,
    paidByOwnIncome: 90_000,
    paidBySocietyCash: 50_000,
    ownLeftover: 0,
    grantLeftover: 0,
  });
});

test("registrations above the other expenses leave money in the society cash", () => {
  const f = activityFunding([
    e("in", 50_000, "registration"),
    e("out", 30_000, "purchase"),
    e("in", 20_000, "donation", null, true),
  ]);
  expect(f).toMatchObject({ paidByOwnIncome: 30_000, paidBySocietyCash: 0, ownLeftover: 20_000, grantLeftover: 0 });
});

test("leftovers by origin add up to the activity result (3k registrations + 3k grant − 2k food paid by the grant)", () => {
  const f = activityFunding([
    e("in", 300_000, "registration"),
    e("in", 300_000, "council_grant", "g1"),
    e("out", 200_000, "purchase", "g1"),
  ]);
  expect(f).toMatchObject({ paidByGrant: 200_000, ownLeftover: 300_000, grantLeftover: 100_000, paidBySocietyCash: 0 });
  expect(f.ownLeftover + f.grantLeftover - f.paidBySocietyCash).toBe(400_000);
});
