import { expect, test } from "bun:test";
import { auditChanges, auditSubject } from "./audit-diff";

test("an update lists only the fields that changed, without technical fields", () => {
  const before = { id: "1", description: "Lanche", amount: 4_000, updatedAt: "2026-01-01", category: "purchase" };
  const after = { id: "1", description: "Lanche", amount: 4_500, updatedAt: "2026-01-02", category: "purchase" };
  expect(auditChanges(before, after)).toEqual([{ field: "amount", before: 4_000, after: 4_500 }]);
});

test("a creation lists the filled fields; a deletion the removed ones", () => {
  expect(auditChanges(null, { id: "1", title: "Plenária", location: null })).toEqual([{ field: "title", before: null, after: "Plenária" }]);
  expect(auditChanges({ purpose: "Eventos" }, undefined)).toEqual([{ field: "purpose", before: "Eventos", after: null }]);
});

test("the subject comes from the most descriptive field available", () => {
  expect(auditSubject(null, { description: "Churrasco" })).toBe("Churrasco");
  expect(auditSubject({ fullName: "Ana" }, null)).toBe("Ana");
  expect(auditSubject({ year: 2026 }, { year: 2026 })).toBeNull();
});
