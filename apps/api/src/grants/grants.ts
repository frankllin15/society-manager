import { schema } from "@sm/db";
import { type GrantInput, grantExecution } from "@sm/shared";
import { and, asc, eq, inArray, isNull, lte } from "drizzle-orm";
import { withEntries } from "../cash/entries";
import { db } from "../platform/db";
import { type Actor, orgWrite } from "../platform/org-write";
import { refuse } from "../platform/refusal";

// Verbas do Conselho: o valor aprovado e a execução pelos Lançamentos ligados a cada uma.

/** Verbas do ano com a execução calculada pelos lançamentos ligados (não excluídos), opcionalmente até uma data. */
export async function grantsOfYear(orgId: string, year: number, until?: string) {
  const grants = await db
    .select()
    .from(schema.councilGrants)
    .where(and(eq(schema.councilGrants.organizationId, orgId), eq(schema.councilGrants.year, year)))
    .orderBy(asc(schema.councilGrants.createdAt));
  const entries = grants.length
    ? await db
        .select()
        .from(schema.entries)
        .where(
          and(
            eq(schema.entries.organizationId, orgId),
            isNull(schema.entries.deletedAt),
            inArray(
              schema.entries.grantId,
              grants.map((g) => g.id),
            ),
            until ? lte(schema.entries.date, until) : undefined,
          ),
        )
        .orderBy(asc(schema.entries.date))
    : [];
  const byGrant = Map.groupBy(entries, (e) => e.grantId!);
  return grants.map((g) => ({
    ...g,
    entries: byGrant.get(g.id) ?? [],
    execution: grantExecution(g.approvedAmount, byGrant.get(g.id) ?? []),
  }));
}

const grantWhere = (orgId: string, id: string) =>
  and(eq(schema.councilGrants.organizationId, orgId), eq(schema.councilGrants.id, id));

export async function createGrant(actor: Actor, input: GrantInput) {
  return orgWrite(actor, async ({ tx, orgId, audit }) => {
    const [row] = await tx
      .insert(schema.councilGrants)
      .values({ ...input, organizationId: orgId })
      .returning();
    await audit({ entity: "council_grant", entityId: row!.id, action: "create", after: row });
    return row!;
  });
}

export async function updateGrant(actor: Actor, id: string, input: GrantInput) {
  return orgWrite(actor, async ({ tx, orgId, audit }) => {
    const where = grantWhere(orgId, id);
    const [before] = await tx.select().from(schema.councilGrants).where(where);
    if (!before) throw refuse("not_found", 404);
    const [row] = await tx
      .update(schema.councilGrants)
      .set({ ...input, updatedAt: new Date() })
      .where(where)
      .returning();
    await audit({ entity: "council_grant", entityId: row!.id, action: "update", before, after: row });
    return row!;
  });
}

/** Excluir a verba só desfaz as ligações: os lançamentos continuam no Caixa. Com lançamento em mês fechado, não exclui. */
export async function removeGrant(actor: Actor, id: string) {
  await withEntries(actor, async (entries, { tx, orgId, audit }) => {
    const where = grantWhere(orgId, id);
    const [before] = await tx.select().from(schema.councilGrants).where(where);
    if (!before) throw refuse("not_found", 404);
    await entries.unlink("grantId", before.id);
    await tx.delete(schema.councilGrants).where(where);
    await audit({ entity: "council_grant", entityId: before.id, action: "delete", before });
  });
}
