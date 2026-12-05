import { expect, test } from "bun:test";
import { ageOn, memberStatistics } from "./report";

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

test("education is counted in the Federation bands by the level completed", () => {
  const base = { type: "active" as const, birthDate: null, sex: null, maritalStatus: null, hasChildren: null };
  const s = memberStatistics(
    [
      "elementary_incomplete",
      "high_school_incomplete",
      "high_school",
      "undergraduate_incomplete",
      "technical",
      "undergraduate",
      "masters",
      "postdoc",
      null,
    ].map((education) => ({ ...base, education })),
    "2026-10-15",
  );
  expect(s.byEducation).toEqual({
    elementary: 2,
    high_school: 2,
    technical: 1,
    undergraduate: 1,
    postgraduate: 2,
    unknown: 1,
  });
});
