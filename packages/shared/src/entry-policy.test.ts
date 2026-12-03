import { expect, test } from "bun:test";
import { categoryProblem, entryChangeProblem, entryPolicy } from "./entry-policy";

test("a manual entry changes freely, but never into a monthly fee or a transfer", () => {
  expect(entryChangeProblem("manual", { amount: 10, category: "donation", personId: null })).toBeNull();
  expect(entryChangeProblem("manual", { category: "monthly_fee" })).toBe("use_monthly_fees");
  expect(entryChangeProblem("manual", { category: "transfer_in" })).toBe("use_transfer");
  expect(entryPolicy("manual")).toMatchObject({ canSplit: true, canDelete: true });
});

test("the ACI entry only changes its links in the cash book and is never deleted there", () => {
  expect(entryChangeProblem("aci", { grantId: null, activityId: null })).toBeNull();
  expect(entryChangeProblem("aci", { amount: 1 })).toBe("use_aci");
  expect(entryPolicy("aci")).toMatchObject({ canSplit: false, canDelete: false });
});

test("a monthly fee keeps its category; a transfer has no person nor third-party flag", () => {
  expect(entryChangeProblem("monthly_fee", { amount: 1, date: "2025-01-01" })).toBeNull();
  expect(entryChangeProblem("monthly_fee", { category: "donation" })).toBe("use_monthly_fees");
  expect(entryChangeProblem("transfer", { amount: 1, accountId: "x" })).toBeNull();
  expect(entryChangeProblem("transfer", { personId: "x" })).toBe("use_transfer");
  expect(entryChangeProblem("transfer", { thirdParty: true })).toBe("use_transfer");
});

test("fields sent as undefined are not changes", () => {
  expect(entryChangeProblem("aci", { amount: undefined, grantId: null })).toBeNull();
});

test("each origin creates only its own categories", () => {
  expect(categoryProblem("monthly_fee", "monthly_fee")).toBeNull();
  expect(categoryProblem("aci", "federation_dues")).toBeNull();
  expect(categoryProblem("aci", "purchase")).toBe("use_aci");
  expect(categoryProblem("transfer", "purchase")).toBe("use_transfer");
  expect(categoryProblem("manual", "federation_dues")).toBeNull();
});
