import { schema } from "@sm/db";
import { accountSchema } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { audit } from "../audit";
import { db } from "../db";
import type { TenantEnv } from "../tenancy";

const idParam = z.object({ id: z.uuid() });

export const accountRoutes = new Hono<TenantEnv>()
  .get("/", async (c) => {
    const rows = await db
      .select()
      .from(schema.accounts)
      .where(eq(schema.accounts.organizationId, c.var.orgId))
      .orderBy(asc(schema.accounts.name));
    return c.json(rows);
  })
  .post("/", zValidator("json", accountSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const row = await db.transaction(async (tx) => {
      const [row] = await tx.insert(schema.accounts).values({ ...c.req.valid("json"), organizationId: orgId }).returning();
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "account", entityId: row!.id, action: "create", after: row });
      return row!;
    });
    return c.json(row, 201);
  })
  .patch("/:id", zValidator("param", idParam), zValidator("json", accountSchema.partial()), async (c) => {
    const { orgId, mandate } = c.var;
    const where = and(eq(schema.accounts.organizationId, orgId), eq(schema.accounts.id, c.req.valid("param").id));
    const row = await db.transaction(async (tx) => {
      const [before] = await tx.select().from(schema.accounts).where(where);
      if (!before) return null;
      const [row] = await tx.update(schema.accounts).set({ ...c.req.valid("json"), updatedAt: new Date() }).where(where).returning();
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "account", entityId: row!.id, action: "update", before, after: row });
      return row!;
    });
    return row ? c.json(row) : c.json({ error: "not_found" }, 404);
  });
