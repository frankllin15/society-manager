import { expect, test } from "bun:test";
import { ageOn, financialSummary, memberStatistics } from "./report";

test("age counts a birthday only once it has passed", () => {
  expect(ageOn("2001-10-17", "2026-10-16")).toBe(24);
  expect(ageOn("2001-10-17", "2026-10-17")).toBe(25);
});

test("statistics group members on the cut-off date and count missing data", () => {
  const base = { maritalStatus: null, education: null, hasChildren: null };
  const s = memberStatistics(
    [
      { ...base, type: "active", birthDate: "2001-10-17", sex: "female", hasChildren: true },
      { ...base, type: "active", birthDate: "1990-01-01", sex: "male" },
      { ...base, type: "cooperating", birthDate: null, sex: null, education: "undergraduate" },
    ],
    "2026-10-15",
  );
  expect(s.total).toBe(3);
  expect(s.byType).toEqual({ active: 2, cooperating: 1 });
  expect(s.bySex).toEqual({ female: 1, male: 1, unknown: 1 });
  expect(s.byAge).toEqual({ "20 a 24": 1, "35 ou mais": 1, "sem data de nascimento": 1 });
  expect(s.byChildren).toEqual({ yes: 1, unknown: 2 });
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

test("education is counted in the Federation bands by the level completed", () => {
  const base = { type: "active" as const, birthDate: null, sex: null, maritalStatus: null, hasChildren: null };
  const s = memberStatistics(
    ["elementary_incomplete", "high_school_incomplete", "high_school", "undergraduate_incomplete", "technical", "undergraduate", "masters", "postdoc", null].map(
      (education) => ({ ...base, education }),
    ),
    "2026-10-15",
  );
  expect(s.byEducation).toEqual({ elementary: 2, high_school: 2, technical: 1, undergraduate: 1, postgraduate: 2, unknown: 1 });
});
