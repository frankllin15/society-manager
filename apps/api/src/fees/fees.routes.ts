import { feePaymentSchema } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db } from "../platform/db";
import { schema } from "@sm/db";
import { feeOverview, payFees } from "./contributions";
import type { TenantEnv } from "../platform/tenancy";

const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

export const monthlyFeeRoutes = new Hono<TenantEnv>()
  .get("/", zValidator("query", yearQuery), async (c) => {
    const { orgId } = c.var;
    const { year } = c.req.valid("query");
    return c.json(await feeOverview(orgId, year));
  })

  // Detalhe de um pagamento (clique no ✓ da grade), para conferir ou desfazer.
  .get("/payments/:id", zValidator("param", z.object({ id: z.uuid() })), async (c) => {
    const { orgId } = c.var;
    const { id } = c.req.valid("param");
    const [payment] = await db
      .select({
        id: schema.entries.id,
        date: schema.entries.date,
        amount: schema.entries.amount,
        description: schema.entries.description,
        accountName: schema.accounts.name,
      })
      .from(schema.entries)
      .innerJoin(schema.accounts, eq(schema.accounts.id, schema.entries.accountId))
      .where(
        and(
          eq(schema.entries.organizationId, orgId),
          eq(schema.entries.id, id),
          eq(schema.entries.category, "monthly_fee"),
          isNull(schema.entries.deletedAt),
        ),
      );
    if (!payment) return c.json({ error: "not_found" }, 404);
    const coverages = await db
      .select({ fullName: schema.people.fullName, year: schema.feeCoverages.year, month: schema.feeCoverages.month })
      .from(schema.feeCoverages)
      .innerJoin(schema.people, eq(schema.people.id, schema.feeCoverages.personId))
      .where(eq(schema.feeCoverages.entryId, id))
      .orderBy(schema.people.fullName, schema.feeCoverages.year, schema.feeCoverages.month);
    return c.json({ ...payment, coverages });
  })

  .post("/", zValidator("json", feePaymentSchema), async (c) => {
    const result = await payFees(c.var, c.req.valid("json"));
    if ("error" in result) {
      const status = result.error === "invalid_reference" ? 400 : 409;
      return c.json({ error: result.error, details: "details" in result ? result.details : [] }, status);
    }
    return c.json(result.entry, 201);
  });
