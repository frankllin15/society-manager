import { schema } from "@sm/db";
import { accountSchema } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db } from "../platform/db";
import { orgWrite } from "../platform/org-write";
import type { TenantEnv } from "../platform/tenancy";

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
    const row = await orgWrite(c.var, async ({ tx, orgId, audit }) => {
      const [row] = await tx.insert(schema.accounts).values({ ...c.req.valid("json"), organizationId: orgId }).returning();
      await audit({ entity: "account", entityId: row!.id, action: "create", after: row });
      return row!;
    });
    return c.json(row, 201);
  })
  .patch("/:id", zValidator("param", idParam), zValidator("json", accountSchema.partial()), async (c) => {
    const row = await orgWrite(c.var, async ({ tx, audit, inOrg }) => {
      const where = inOrg(schema.accounts, eq(schema.accounts.id, c.req.valid("param").id));
      const [before] = await tx.select().from(schema.accounts).where(where);
      if (!before) return null;
      const [row] = await tx.update(schema.accounts).set({ ...c.req.valid("json"), updatedAt: new Date() }).where(where).returning();
      await audit({ entity: "account", entityId: row!.id, action: "update", before, after: row });
      return row!;
    });
    return row ? c.json(row) : c.json({ error: "not_found" }, 404);
  });
