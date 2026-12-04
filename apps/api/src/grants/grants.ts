import { schema } from "@sm/db";
import { grantExecution } from "@sm/shared";
import { and, asc, eq, inArray, isNull, lte } from "drizzle-orm";
import { db } from "../platform/db";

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
            inArray(schema.entries.grantId, grants.map((g) => g.id)),
            until ? lte(schema.entries.date, until) : undefined,
          ),
        )
        .orderBy(asc(schema.entries.date))
    : [];
  const byGrant = Map.groupBy(entries, (e) => e.grantId!);
  return grants.map((g) => ({ ...g, entries: byGrant.get(g.id) ?? [], execution: grantExecution(g.approvedAmount, byGrant.get(g.id) ?? []) }));
}
