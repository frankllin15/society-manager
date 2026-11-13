import { schema } from "@sm/db";
import { activityFunding, activitySchema, attendanceSchema, membershipOn, summarize } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, asc, count, eq, gte, inArray, isNull, lt } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { audit } from "../audit";
import { db } from "../db";
import type { TenantEnv } from "../tenancy";

const idParam = z.object({ id: z.uuid() });
const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });
// personId: só as atividades de que a pessoa participou (atalho na ficha da pessoa).
const listQuery = yearQuery.extend({ personId: z.uuid().optional() });

const activityWhere = (orgId: string, id: string) =>
  and(eq(schema.activities.organizationId, orgId), eq(schema.activities.id, id));

export const activityRoutes = new Hono<TenantEnv>()
  .get("/", zValidator("query", listQuery), async (c) => {
    const { orgId } = c.var;
    const { year, personId } = c.req.valid("query");
    const activities = await db
      .select()
      .from(schema.activities)
      .where(
        and(
          eq(schema.activities.organizationId, orgId),
          gte(schema.activities.startDate, `${year}-01-01`),
          lt(schema.activities.startDate, `${year + 1}-01-01`),
          personId
            ? inArray(
                schema.activities.id,
                db.select({ id: schema.activityAttendance.activityId }).from(schema.activityAttendance).where(eq(schema.activityAttendance.personId, personId)),
              )
            : undefined,
        ),
      )
      .orderBy(asc(schema.activities.startDate));
    const ids = activities.map((a) => a.id);
    const attendance = ids.length
      ? await db
          .select({ activityId: schema.activityAttendance.activityId, total: count() })
          .from(schema.activityAttendance)
          .where(inArray(schema.activityAttendance.activityId, ids))
          .groupBy(schema.activityAttendance.activityId)
      : [];
    const named = new Map(attendance.map((a) => [a.activityId, a.total]));
    return c.json(activities.map((a) => ({ ...a, attendeesCount: (named.get(a.id) ?? 0) + a.guestsCount })));
  })

  .get("/:id", zValidator("param", idParam), async (c) => {
    const { orgId } = c.var;
    const { id } = c.req.valid("param");
    const [activity] = await db.select().from(schema.activities).where(activityWhere(orgId, id));
    if (!activity) return c.json({ error: "not_found" }, 404);
    const [attendance, memberships, transactions] = await Promise.all([
      db
        .select({ personId: schema.activityAttendance.personId, role: schema.activityAttendance.role, fullName: schema.people.fullName })
        .from(schema.activityAttendance)
        .innerJoin(schema.people, eq(schema.people.id, schema.activityAttendance.personId))
        .where(eq(schema.activityAttendance.activityId, id))
        .orderBy(asc(schema.people.fullName)),
      db.select().from(schema.memberships).where(eq(schema.memberships.organizationId, orgId)),
      db
        .select()
        .from(schema.transactions)
        .where(and(eq(schema.transactions.organizationId, orgId), eq(schema.transactions.activityId, id), isNull(schema.transactions.deletedAt)))
        .orderBy(asc(schema.transactions.date)),
    ]);
    // Situação de cada participante no dia da atividade, para o relatório separar sócios de não sócios.
    const byPerson = Map.groupBy(memberships, (m) => m.personId);
    return c.json({
      ...activity,
      attendees: attendance.map((a) => ({ ...a, membershipType: membershipOn(byPerson.get(a.personId) ?? [], activity.startDate)?.type ?? null })),
      transactions,
      totals: summarize(transactions),
      funding: activityFunding(transactions),
    });
  })

  .post("/", zValidator("json", activitySchema), async (c) => {
    const { orgId, mandate } = c.var;
    const row = await db.transaction(async (tx) => {
      const [row] = await tx.insert(schema.activities).values({ ...c.req.valid("json"), organizationId: orgId }).returning();
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "activity", entityId: row!.id, action: "create", after: row });
      return row!;
    });
    return c.json(row, 201);
  })

  .patch("/:id", zValidator("param", idParam), zValidator("json", activitySchema), async (c) => {
    const { orgId, mandate } = c.var;
    const where = activityWhere(orgId, c.req.valid("param").id);
    const row = await db.transaction(async (tx) => {
      const [before] = await tx.select().from(schema.activities).where(where);
      if (!before) return null;
      const [row] = await tx.update(schema.activities).set({ ...c.req.valid("json"), updatedAt: new Date() }).where(where).returning();
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "activity", entityId: row!.id, action: "update", before, after: row });
      return row!;
    });
    return row ? c.json(row) : c.json({ error: "not_found" }, 404);
  })

  .put("/:id/attendance", zValidator("param", idParam), zValidator("json", attendanceSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const { id } = c.req.valid("param");
    const { attendees, guestsCount } = c.req.valid("json");
    const personIds = [...new Set(attendees.map((a) => a.personId))];
    const result = await db.transaction(async (tx) => {
      const [activity] = await tx.select().from(schema.activities).where(activityWhere(orgId, id));
      if (!activity) return { error: "not_found" as const };
      const known = personIds.length
        ? await tx
            .select({ id: schema.people.id })
            .from(schema.people)
            .where(and(eq(schema.people.organizationId, orgId), inArray(schema.people.id, personIds)))
        : [];
      if (known.length !== personIds.length) return { error: "invalid_reference" as const };

      const before = await tx.select().from(schema.activityAttendance).where(eq(schema.activityAttendance.activityId, id));
      await tx.delete(schema.activityAttendance).where(eq(schema.activityAttendance.activityId, id));
      // Mesma pessoa repetida na lista fica com o último papel informado.
      const unique = [...new Map(attendees.map((a) => [a.personId, a])).values()];
      if (unique.length) {
        await tx.insert(schema.activityAttendance).values(unique.map((a) => ({ organizationId: orgId, activityId: id, personId: a.personId, role: a.role })));
      }
      await tx.update(schema.activities).set({ guestsCount, updatedAt: new Date() }).where(eq(schema.activities.id, id));
      await audit(tx, {
        organizationId: orgId,
        userId: mandate.userId,
        entity: "activity_attendance",
        entityId: id,
        action: "update",
        before: { attendees: before.map((b) => ({ personId: b.personId, role: b.role })), guestsCount: activity.guestsCount },
        after: { attendees: unique, guestsCount },
      });
      return { ok: true as const };
    });
    if ("error" in result) return c.json({ error: result.error }, result.error === "not_found" ? 404 : 400);
    return c.json(result);
  })

  // Excluir a atividade apaga a presença e desliga os lançamentos (eles continuam no Caixa).
  .delete("/:id", zValidator("param", idParam), async (c) => {
    const { orgId, mandate } = c.var;
    const where = activityWhere(orgId, c.req.valid("param").id);
    const removed = await db.transaction(async (tx) => {
      const [before] = await tx.select().from(schema.activities).where(where);
      if (!before) return false;
      const attendance = await tx.delete(schema.activityAttendance).where(eq(schema.activityAttendance.activityId, before.id)).returning();
      await tx.update(schema.transactions).set({ activityId: null }).where(eq(schema.transactions.activityId, before.id));
      await tx.delete(schema.activities).where(where);
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "activity", entityId: before.id, action: "delete", before: { ...before, attendance } });
      return true;
    });
    return removed ? c.json({ ok: true }) : c.json({ error: "not_found" }, 404);
  });
