import { schema } from "@sm/db";
import { zValidator } from "@hono/zod-validator";
import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { orgWrite } from "../platform/org-write";
import { db } from "../platform/db";
import { lockOrganization } from "./entries";
import type { TenantEnv } from "../platform/tenancy";

const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });
const monthRef = z.object({ year: z.coerce.number().int().min(2000).max(2100), month: z.coerce.number().int().min(1).max(12) });

const closingWhere = (orgId: string, year: number, month: number) =>
  and(eq(schema.monthClosings.organizationId, orgId), eq(schema.monthClosings.year, year), eq(schema.monthClosings.month, month));

export const closingRoutes = new Hono<TenantEnv>()
  .get("/", zValidator("query", yearQuery), async (c) => {
    const rows = await db
      .select({ month: schema.monthClosings.month, closedAt: schema.monthClosings.closedAt, closedBy: schema.authUsers.email })
      .from(schema.monthClosings)
      .innerJoin(schema.authUsers, eq(schema.authUsers.id, schema.monthClosings.closedBy))
      .where(and(eq(schema.monthClosings.organizationId, c.var.orgId), eq(schema.monthClosings.year, c.req.valid("query").year)))
      .orderBy(asc(schema.monthClosings.month));
    return c.json(rows);
  })

  .post("/", zValidator("json", monthRef), async (c) => {
    const { orgId, mandate } = c.var;
    const { year, month } = c.req.valid("json");
    const row = await orgWrite(c.var, async ({ tx, audit }) => {
      // Mesma trava das gravações de lançamento: nada entra no mês enquanto ele fecha.
      await lockOrganization(tx, orgId);
      const [existing] = await tx.select().from(schema.monthClosings).where(closingWhere(orgId, year, month));
      if (existing) return null;
      const [row] = await tx.insert(schema.monthClosings).values({ organizationId: orgId, year, month, closedBy: mandate.userId }).returning();
      await audit({ entity: "month_closing", entityId: row!.id, action: "create", after: row });
      return row!;
    });
    return row ? c.json(row, 201) : c.json({ error: "month_already_closed" }, 409);
  })

  // Reabrir é permitido a qualquer membro da diretoria; o histórico guarda quem reabriu e quando.
  .delete("/:year/:month", zValidator("param", monthRef), async (c) => {
    const { orgId } = c.var;
    const { year, month } = c.req.valid("param");
    const removed = await orgWrite(c.var, async ({ tx, audit }) => {
      await lockOrganization(tx, orgId);
      const [before] = await tx.delete(schema.monthClosings).where(closingWhere(orgId, year, month)).returning();
      if (!before) return false;
      await audit({ entity: "month_closing", entityId: before.id, action: "delete", before });
      return true;
    });
    return removed ? c.json({ ok: true }) : c.json({ error: "not_found" }, 404);
  });
