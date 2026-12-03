import { schema } from "@sm/db";
import { entrySchema, splitSchema, transferSchema } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, asc, eq, gte, inArray, isNull, lt } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db } from "../db";
import { withEntries } from "../entries";
import type { TenantEnv } from "../tenancy";

const idParam = z.object({ id: z.uuid() });
const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

export const entryRoutes = new Hono<TenantEnv>()
  .get("/", zValidator("query", yearQuery), async (c) => {
    const { orgId } = c.var;
    const { year } = c.req.valid("query");
    const [rows, [socialYear]] = await Promise.all([
      db
        .select()
        .from(schema.entries)
        .where(
          and(
            eq(schema.entries.organizationId, orgId),
            isNull(schema.entries.deletedAt),
            gte(schema.entries.date, `${year}-01-01`),
            lt(schema.entries.date, `${year + 1}-01-01`),
          ),
        )
        .orderBy(asc(schema.entries.date), asc(schema.entries.createdAt)),
      db
        .select({ openingBalance: schema.socialYears.openingBalance })
        .from(schema.socialYears)
        .where(and(eq(schema.socialYears.organizationId, orgId), eq(schema.socialYears.year, year))),
    ]);
    const attachments = rows.length
      ? await db
          .select({
            id: schema.attachments.id,
            entryId: schema.attachments.entryId,
            fileName: schema.attachments.fileName,
            provider: schema.attachments.provider,
          })
          .from(schema.attachments)
          .where(and(eq(schema.attachments.organizationId, orgId), inArray(schema.attachments.entryId, rows.map((r) => r.id))))
      : [];
    const byTransaction = Map.groupBy(attachments, (a) => a.entryId);
    return c.json({
      year,
      openingBalance: socialYear?.openingBalance ?? null,
      rows: rows.map((r) => ({ ...r, attachments: byTransaction.get(r.id) ?? [] })),
    });
  })

  .post("/", zValidator("json", entrySchema), async (c) => {
    const row = await withEntries(c.var, (entries) => entries.create(c.req.valid("json")));
    return c.json(row, 201);
  })

  .post("/transfer", zValidator("json", transferSchema), async (c) => {
    const legs = await withEntries(c.var, (entries) => entries.transfer(c.req.valid("json")));
    return c.json(legs, 201);
  })

  .post("/:id/split", zValidator("param", idParam), zValidator("json", splitSchema), async (c) => {
    const rows = await withEntries(c.var, (entries) => entries.split(c.req.valid("param").id, c.req.valid("json")));
    return c.json(rows, 201);
  })

  .patch("/:id", zValidator("param", idParam), zValidator("json", entrySchema.partial()), async (c) => {
    const row = await withEntries(c.var, (entries) => entries.update(c.req.valid("param").id, c.req.valid("json")));
    return c.json(row);
  })

  .delete("/:id", zValidator("param", idParam), async (c) => {
    await withEntries(c.var, (entries) => entries.remove(c.req.valid("param").id));
    return c.json({ ok: true });
  });
