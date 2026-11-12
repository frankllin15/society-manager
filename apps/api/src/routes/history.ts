import { schema } from "@sm/db";
import { zValidator } from "@hono/zod-validator";
import { and, desc, eq, lt, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db } from "../db";
import type { TenantEnv } from "../tenancy";

const historyQuery = z.object({
  entity: z.string().max(40).optional(),
  entityId: z.string().max(64).optional(),
  // Cursor "instante|id". O instante vem do banco com microssegundos (o Date do JS perderia precisão)
  // e o id desempata registros da mesma transação, que têm o mesmo instante.
  before: z.string().regex(/^[0-9:. +-]{19,40}\|[0-9a-f-]{36}$/).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const historyRoutes = new Hono<TenantEnv>().get("/", zValidator("query", historyQuery), async (c) => {
  const { entity, entityId, before, limit } = c.req.valid("query");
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
      userEmail: schema.authUsers.email,
    })
    .from(schema.auditLogs)
    .innerJoin(schema.authUsers, eq(schema.authUsers.id, schema.auditLogs.userId))
    .where(
      and(
        eq(schema.auditLogs.organizationId, c.var.orgId),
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
  return c.json({
    rows: page.map(({ cursorAt: _c, ...r }) => ({ ...r, before: r.before as Record<string, unknown> | null, after: r.after as Record<string, unknown> | null })),
    nextBefore: rows.length > limit && last ? `${last.cursorAt}|${last.id}` : null,
  });
});
