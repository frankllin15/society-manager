import { schema } from "@sm/db";
import { and, asc, eq } from "drizzle-orm";
import { db } from "../platform/db";
import { type Actor, lockOrganization, orgWrite } from "../platform/org-write";
import { refuse } from "../platform/refusal";

// Fechamento de mês: congela os Lançamentos do mês até ser reaberto (a conferência fica em entries.ts).

const closingWhere = (orgId: string, year: number, month: number) =>
  and(
    eq(schema.monthClosings.organizationId, orgId),
    eq(schema.monthClosings.year, year),
    eq(schema.monthClosings.month, month),
  );

export const closingsOf = (orgId: string, year: number) =>
  db
    .select({
      month: schema.monthClosings.month,
      closedAt: schema.monthClosings.closedAt,
      closedBy: schema.authUsers.email,
    })
    .from(schema.monthClosings)
    .innerJoin(schema.authUsers, eq(schema.authUsers.id, schema.monthClosings.closedBy))
    .where(and(eq(schema.monthClosings.organizationId, orgId), eq(schema.monthClosings.year, year)))
    .orderBy(asc(schema.monthClosings.month));

export async function closeMonth(actor: Actor, year: number, month: number) {
  return orgWrite(actor, async ({ tx, orgId, userId, audit }) => {
    // Mesma trava das gravações de lançamento: nada entra no mês enquanto ele fecha.
    await lockOrganization(tx, orgId);
    const [existing] = await tx
      .select()
      .from(schema.monthClosings)
      .where(closingWhere(orgId, year, month));
    if (existing) throw refuse("month_already_closed", 409);
    const [row] = await tx
      .insert(schema.monthClosings)
      .values({ organizationId: orgId, year, month, closedBy: userId })
      .returning();
    await audit({ entity: "month_closing", entityId: row!.id, action: "create", after: row });
    return row!;
  });
}

/** Reabrir é permitido a qualquer membro da diretoria; o histórico guarda quem reabriu e quando. */
export async function reopenMonth(actor: Actor, year: number, month: number) {
  await orgWrite(actor, async ({ tx, orgId, audit }) => {
    await lockOrganization(tx, orgId);
    const [before] = await tx
      .delete(schema.monthClosings)
      .where(closingWhere(orgId, year, month))
      .returning();
    if (!before) throw refuse("not_found", 404);
    await audit({ entity: "month_closing", entityId: before.id, action: "delete", before });
  });
}
