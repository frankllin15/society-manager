import { schema } from "@sm/db";
import { socialYearSchema } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, count, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { audit } from "../audit";
import { db } from "../db";
import type { TenantEnv } from "../tenancy";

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
  // Parâmetros decididos em plenária; qualquer membro da diretoria registra.
  .put(
    "/:year",
    zValidator("param", yearParam),
    zValidator("json", socialYearSchema),
    async (c) => {
      const { year } = c.req.valid("param");
      const input = c.req.valid("json");
      const { orgId, mandate } = c.var;

      const saved = await db.transaction(async (tx) => {
        const where = and(eq(schema.socialYears.organizationId, orgId), eq(schema.socialYears.year, year));
        const [before] = await tx.select().from(schema.socialYears).where(where);
        // Pagamentos do modelo antigo sumiriam da grade do novo: é preciso desfazê-los antes de trocar.
        if (before && before.feeModel !== input.feeModel) {
          const [paid] = await tx
            .select({ n: count() })
            .from(schema.feeCoverages)
            .where(and(eq(schema.feeCoverages.organizationId, orgId), eq(schema.feeCoverages.year, year)));
          if (paid!.n > 0) return { error: "fee_model_has_payments" as const, count: paid!.n };
        }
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
      if ("error" in saved) return c.json(saved, 409);
      return c.json(saved);
    },
  );
