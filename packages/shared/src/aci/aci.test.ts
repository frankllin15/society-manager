import { expect, test } from "bun:test";
import { calculateFederationDues, perMemberDues } from "./aci";

const dues = (minimumWage: number, rateBps: number, members = 1) =>
  calculateFederationDues({
    basis: "allActive",
    activeMembers: members,
    contributingMembers: members,
    minimumWage,
    rateBps,
  });

test("2026: 2% of R$ 1.621 = R$ 32,42, rounded to R$ 32 per member before multiplying", () => {
  const r = calculateFederationDues({
    basis: "contributors",
    activeMembers: 29,
    contributingMembers: 22,
    minimumWage: 162_100,
    rateBps: 200,
  });
  expect(r).toEqual({ memberCount: 22, exactPerMember: 3_242, perMember: 3_200, total: 70_400 });
});

test("per-member rounding goes to the nearest real, half up", () => {
  expect(dues(132_000, 300).perMember).toBe(4_000); // 3% de R$ 1.320 = R$ 39,60 → R$ 40
  expect(dues(162_500, 200).perMember).toBe(3_300); // R$ 32,50 → R$ 33
  expect(dues(162_450, 200).perMember).toBe(3_200); // R$ 32,49 → R$ 32
  expect(dues(132_000, 300, 14).total).toBe(56_000);
});

test("exact value keeps cents for display, rounded to the cent", () => {
  expect(dues(162_175, 200).exactPerMember).toBe(3_244); // 32,435 → 32,44
});

test("the per-member value of the ACI and the Anuidade rounds to the nearest real", () => {
  expect(perMemberDues(162_100, 200)).toBe(3_200);
  expect(perMemberDues(162_500, 200)).toBe(3_300);
});
