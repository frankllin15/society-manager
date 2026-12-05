import { expect, test } from "bun:test";
import { matchesFilters, NONE, noFilters } from "./cash-filters";

const t = (over: object = {}) => ({
  description: "Lanche da reunião",
  category: "purchase",
  direction: "out" as const,
  accountId: "banco",
  personId: null,
  activityId: "retiro",
  grantId: null,
  attachments: [] as unknown[],
  ...over,
});

test("no filter lets everything through", () => {
  expect(matchesFilters(t(), noFilters)).toBe(true);
});

test("each column filter, the 'without' option and text without accents", () => {
  expect(matchesFilters(t(), { ...noFilters, text: "REUNIAO" })).toBe(true);
  expect(matchesFilters(t(), { ...noFilters, text: "culto" })).toBe(false);
  expect(matchesFilters(t(), { ...noFilters, direction: "in" })).toBe(false);
  expect(matchesFilters(t(), { ...noFilters, category: "purchase", account: "banco" })).toBe(true);
  expect(matchesFilters(t(), { ...noFilters, person: NONE })).toBe(true);
  expect(matchesFilters(t(), { ...noFilters, activity: NONE })).toBe(false);
  expect(matchesFilters(t(), { ...noFilters, activity: "retiro" })).toBe(true);
  expect(matchesFilters(t(), { ...noFilters, receipt: "without" })).toBe(true);
  expect(matchesFilters(t({ attachments: [{}] }), { ...noFilters, receipt: "without" })).toBe(false);
  expect(matchesFilters(t({ attachments: [{}] }), { ...noFilters, receipt: "with" })).toBe(true);
});
