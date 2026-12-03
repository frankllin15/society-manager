import { schema } from "@sm/db";
import { grantExecution, grantSchema } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, asc, eq, inArray, isNull, lte } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { audit } from "../audit";
import { db } from "../db";
import { withEntries } from "../entries";
import type { TenantEnv } from "../tenancy";

const idParam = z.object({ id: z.uuid() });
const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

const grantWhere = (orgId: string, id: string) => and(eq(schema.councilGrants.organizationId, orgId), eq(schema.councilGrants.id, id));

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

export const grantRoutes = new Hono<TenantEnv>()
  .get("/", zValidator("query", yearQuery), async (c) => c.json(await grantsOfYear(c.var.orgId, c.req.valid("query").year)))

  .post("/", zValidator("json", grantSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const row = await db.transaction(async (tx) => {
      const [row] = await tx.insert(schema.councilGrants).values({ ...c.req.valid("json"), organizationId: orgId }).returning();
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "council_grant", entityId: row!.id, action: "create", after: row });
      return row!;
    });
    return c.json(row, 201);
  })

  .patch("/:id", zValidator("param", idParam), zValidator("json", grantSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const where = grantWhere(orgId, c.req.valid("param").id);
    const row = await db.transaction(async (tx) => {
      const [before] = await tx.select().from(schema.councilGrants).where(where);
      if (!before) return null;
      const [row] = await tx.update(schema.councilGrants).set({ ...c.req.valid("json"), updatedAt: new Date() }).where(where).returning();
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "council_grant", entityId: row!.id, action: "update", before, after: row });
      return row!;
    });
    return row ? c.json(row) : c.json({ error: "not_found" }, 404);
  })

  // Excluir a verba só desfaz as ligações: os lançamentos continuam no Caixa. Com lançamento em mês fechado, não exclui.
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const { orgId, mandate } = c.var;
    const where = grantWhere(orgId, c.req.valid("param").id);
    const removed = await withEntries(c.var, async (entries, tx) => {
      const [before] = await tx.select().from(schema.councilGrants).where(where);
      if (!before) return false;
      await entries.unlink("grantId", before.id);
      await tx.delete(schema.councilGrants).where(where);
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "council_grant", entityId: before.id, action: "delete", before });
      return true;
    });
    return removed ? c.json({ ok: true }) : c.json({ error: "not_found" }, 404);
  });
