import { expect, test } from "bun:test";
import { schema } from "@sm/db";
import { auditChanges, auditFieldLabels } from "@sm/shared";
import { getTableColumns } from "drizzle-orm";

// Coluna nova numa tabela que vai para o Histórico precisa de rótulo (auditFieldLabels) ou de ficar de fora (hidden em audit-diff.ts).
const audited = [
  schema.entries,
  schema.attachments,
  schema.accounts,
  schema.people,
  schema.memberships,
  schema.socialYears,
  schema.mandates,
  schema.activities,
  schema.councilGrants,
  schema.personDonations,
  schema.monthClosings,
  schema.aciPayments,
  schema.elections,
];

test("every column of an audited table has a Histórico label or is hidden on purpose", () => {
  const missing = audited.flatMap((t) =>
    Object.keys(getTableColumns(t)).filter(
      (field) => !auditFieldLabels[field] && auditChanges(null, { [field]: "x" }).length > 0,
    ),
  );
  expect(missing).toEqual([]);
});
