import { expect, test } from "bun:test";
import { formatBRL } from "../money";
import { auditChanges, auditSubject, describeAuditValue } from "./audit-diff";

test("an update lists only the fields that changed, without technical fields", () => {
  const before = { id: "1", description: "Lanche", amount: 4_000, updatedAt: "2026-01-01", category: "purchase" };
  const after = { id: "1", description: "Lanche", amount: 4_500, updatedAt: "2026-01-02", category: "purchase" };
  expect(auditChanges(before, after)).toEqual([{ field: "amount", before: 4_000, after: 4_500 }]);
});

test("a creation lists the filled fields; a deletion the removed ones", () => {
  expect(auditChanges(null, { id: "1", title: "Plenária", location: null })).toEqual([
    { field: "title", before: null, after: "Plenária" },
  ]);
  expect(auditChanges({ purpose: "Eventos" }, undefined)).toEqual([
    { field: "purpose", before: "Eventos", after: null },
  ]);
});

test("the subject comes from the most descriptive field available", () => {
  expect(auditSubject(null, { description: "Churrasco" })).toBe("Churrasco");
  expect(auditSubject({ fullName: "Ana" }, null)).toBe("Ana");
  expect(auditSubject({ year: 2026 }, { year: 2026 })).toBeNull();
});

test("values read as the screen shows them: money, percent, lists, dates and linked records", () => {
  expect(describeAuditValue("amount", 4_500, {})).toBe(formatBRL(4_500));
  expect(describeAuditValue("duesRateBps", 250, {})).toBe("2,5%");
  expect(describeAuditValue("kind", "cash", {})).toBe("Dinheiro em espécie");
  expect(describeAuditValue("date", "2026-03-01", {})).toBe("01/03/2026");
  expect(
    describeAuditValue("personId", "11111111-1111-4111-8111-111111111111", {
      "11111111-1111-4111-8111-111111111111": "Ana",
    }),
  ).toBe("Ana");
  expect(describeAuditValue("personId", "11111111-1111-4111-8111-111111111111", {})).toBe("registro excluído");
  expect(describeAuditValue("notes", null, {})).toBe("vazio");
});
