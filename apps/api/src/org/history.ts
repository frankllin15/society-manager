import { schema } from "@sm/db";
import type { AuditEntity } from "@sm/shared";
import { and, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../platform/db";

// O Histórico da Sociedade, página a página, do mais novo para o mais antigo.

/** Página do Histórico. before é o cursor "instante|id" da página anterior. */
export async function historyPage(
  orgId: string,
  { entity, entityId, before, limit }: { entity?: string; entityId?: string; before?: string; limit: number },
) {
  const [cursorAt, cursorId] = before ? before.split("|") : [];
  const createdAtText = sql<string>`${schema.auditLogs.createdAt}::text`;
  const rows = await db
    .select({
      id: schema.auditLogs.id,
      entity: schema.auditLogs.entity,
      entityId: schema.auditLogs.entityId,
      action: schema.auditLogs.action,
      before: schema.auditLogs.before,
      after: schema.auditLogs.after,
      createdAt: schema.auditLogs.createdAt,
      cursorAt: createdAtText,
      userName: schema.authUsers.name,
    })
    .from(schema.auditLogs)
    .innerJoin(schema.authUsers, eq(schema.authUsers.id, schema.auditLogs.userId))
    .where(
      and(
        eq(schema.auditLogs.organizationId, orgId),
        entity ? eq(schema.auditLogs.entity, entity) : undefined,
        entityId ? eq(schema.auditLogs.entityId, entityId) : undefined,
        cursorAt
          ? or(
              lt(schema.auditLogs.createdAt, sql`${cursorAt}::timestamptz`),
              and(eq(schema.auditLogs.createdAt, sql`${cursorAt}::timestamptz`), lt(schema.auditLogs.id, cursorId!)),
            )
          : undefined,
      ),
    )
    .orderBy(desc(schema.auditLogs.createdAt), desc(schema.auditLogs.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    rows: page.map(({ cursorAt: _c, ...r }) => ({
      ...r,
      entity: r.entity as AuditEntity,
      before: r.before as Record<string, unknown> | null,
      after: r.after as Record<string, unknown> | null,
    })),
    nextBefore: rows.length > limit && last ? `${last.cursorAt}|${last.id}` : null,
    names: await referenceNames(orgId, page),
  };
}

// Campos que guardam o id de outro registro, e a coluna com o nome que a pessoa reconhece.
const references = {
  accountId: { table: schema.accounts, name: schema.accounts.name },
  personId: { table: schema.people, name: schema.people.fullName },
  activityId: { table: schema.activities, name: schema.activities.title },
  grantId: { table: schema.councilGrants, name: schema.councilGrants.purpose },
  customCategoryId: { table: schema.customCategories, name: schema.customCategories.name },
};

/** Nome atual de cada conta, pessoa, atividade e verba citada na página (id → nome). Registro já excluído fica de fora. */
async function referenceNames(orgId: string, page: { before: unknown; after: unknown }[]) {
  const names: Record<string, string> = {};
  await Promise.all(
    Object.entries(references).map(async ([field, { table, name }]) => {
      const ids = new Set<string>();
      for (const r of page) {
        for (const data of [r.before, r.after] as (Record<string, unknown> | null)[]) {
          const id = data?.[field];
          if (typeof id === "string" && z.uuid().safeParse(id).success) ids.add(id);
        }
      }
      if (ids.size === 0) return;
      const found = await db
        .select({ id: table.id, name })
        .from(table)
        .where(and(eq(table.organizationId, orgId), inArray(table.id, [...ids])));
      for (const f of found) names[f.id] = f.name;
    }),
  );
  return names;
}
