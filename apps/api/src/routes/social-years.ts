import { schema } from "@sm/db";
import { socialYearSchema } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { audit } from "../audit";
import { db } from "../db";
import { requireRole, type TenantEnv } from "../tenancy";

const yearParam = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

export const socialYearRoutes = new Hono<TenantEnv>()
  .get("/", async (c) => {
    const rows = await db
      .select()
      .from(schema.socialYears)
      .where(eq(schema.socialYears.organizationId, c.var.orgId))
      .orderBy(desc(schema.socialYears.year));
    return c.json(rows);
  })
  // Parâmetros são decididos em plenária; só presidente e tesoureiro registram.
  .put(
    "/:year",
    requireRole("president", "treasurer"),
    zValidator("param", yearParam),
    zValidator("json", socialYearSchema),
    async (c) => {
      const { year } = c.req.valid("param");
      const input = c.req.valid("json");
      const { orgId, mandate } = c.var;

      const saved = await db.transaction(async (tx) => {
        const where = and(eq(schema.socialYears.organizationId, orgId), eq(schema.socialYears.year, year));
        const [before] = await tx.select().from(schema.socialYears).where(where);
        const [row] = before
          ? await tx.update(schema.socialYears).set({ ...input, updatedAt: new Date() }).where(where).returning()
          : await tx.insert(schema.socialYears).values({ ...input, organizationId: orgId, year }).returning();
        await audit(tx, {
          organizationId: orgId,
          userId: mandate.userId,
          entity: "social_year",
          entityId: row!.id,
          action: before ? "update" : "create",
          before,
          after: row,
        });
        return row!;
      });
      return c.json(saved);
    },
  );
