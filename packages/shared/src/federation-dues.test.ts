import { expect, test } from "bun:test";
import { calculateFederationDues } from "./federation-dues";

test("2026 report: 2% of R$ 1.621 for 22 contributors = R$ 713,24", () => {
  const r = calculateFederationDues({
    basis: "contributors", activeMembers: 29, contributingMembers: 22, minimumWage: 162_100, rateBps: 200,
  });
  expect(r).toEqual({ memberCount: 22, perMember: 3_242, total: 71_324 });
});

test("2023 sheet: 3% of R$ 1.320 for 14 members = R$ 554,40", () => {
  const r = calculateFederationDues({
    basis: "allActive", activeMembers: 14, contributingMembers: 9, minimumWage: 132_000, rateBps: 300,
  });
  expect(r.total).toBe(55_440);
});
