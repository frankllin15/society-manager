import { schema } from "@sm/db";
import { type ActivityInput, type AttendanceInput, activityFunding, summarize } from "@sm/shared";
import { and, asc, count, eq, gte, inArray, isNull, lt } from "drizzle-orm";
import { withEntries } from "../cash/entries";
import { roll } from "../people/roll";
import { db } from "../platform/db";
import { type Actor, orgWrite } from "../platform/org-write";
import { refuse } from "../platform/refusal";

// Atividades da Sociedade: quem participou, os Lançamentos ligados e como foram pagas.

const activityWhere = (orgId: string, id: string) =>
  and(eq(schema.activities.organizationId, orgId), eq(schema.activities.id, id));

/** Atividades do ano; com personId, só as de que a pessoa participou (atalho na ficha da pessoa). */
export async function activitiesOfYear(orgId: string, year: number, personId?: string) {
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
              db
                .select({ id: schema.activityAttendance.activityId })
                .from(schema.activityAttendance)
                .where(eq(schema.activityAttendance.personId, personId)),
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
  return activities.map((a) => ({ ...a, attendeesCount: (named.get(a.id) ?? 0) + a.guestsCount }));
}

export async function activityDetail(orgId: string, id: string) {
  const [activity] = await db.select().from(schema.activities).where(activityWhere(orgId, id));
  if (!activity) throw refuse("not_found", 404);
  const [attendance, members, entries] = await Promise.all([
    db
      .select({
        personId: schema.activityAttendance.personId,
        role: schema.activityAttendance.role,
        fullName: schema.people.fullName,
      })
      .from(schema.activityAttendance)
      .innerJoin(schema.people, eq(schema.people.id, schema.activityAttendance.personId))
      .where(eq(schema.activityAttendance.activityId, id))
      .orderBy(asc(schema.people.fullName)),
    roll(orgId),
    db
      .select()
      .from(schema.entries)
      .where(
        and(
          eq(schema.entries.organizationId, orgId),
          eq(schema.entries.activityId, id),
          isNull(schema.entries.deletedAt),
        ),
      )
      .orderBy(asc(schema.entries.date)),
  ]);
  // Situação de cada participante no dia da atividade, para o relatório separar sócios de não sócios.
  return {
    ...activity,
    attendees: attendance.map((a) => ({ ...a, membershipType: members.typeOn(a.personId, activity.startDate) })),
    // Rol no dia da atividade: a tela de presença marca sócio e não sócio por ele, como o relatório.
    memberTypes: members.typesOn(activity.startDate),
    entries,
    totals: summarize(entries),
    funding: activityFunding(entries),
  };
}

export async function createActivity(actor: Actor, input: ActivityInput) {
  return orgWrite(actor, async ({ tx, orgId, audit }) => {
    const [row] = await tx
      .insert(schema.activities)
      .values({ ...input, organizationId: orgId })
      .returning();
    await audit({ entity: "activity", entityId: row!.id, action: "create", after: row });
    return row!;
  });
}

export async function updateActivity(actor: Actor, id: string, input: ActivityInput) {
  return orgWrite(actor, async ({ tx, orgId, audit }) => {
    const where = activityWhere(orgId, id);
    const [before] = await tx.select().from(schema.activities).where(where);
    if (!before) throw refuse("not_found", 404);
    const [row] = await tx
      .update(schema.activities)
      .set({ ...input, updatedAt: new Date() })
      .where(where)
      .returning();
    await audit({ entity: "activity", entityId: row!.id, action: "update", before, after: row });
    return row!;
  });
}

/** Troca a lista de presença inteira e o número de convidados. */
export async function setAttendance(actor: Actor, id: string, { attendees, guestsCount }: AttendanceInput) {
  const personIds = [...new Set(attendees.map((a) => a.personId))];
  await orgWrite(actor, async ({ tx, orgId, audit, own }) => {
    const [activity] = await tx.select().from(schema.activities).where(activityWhere(orgId, id));
    if (!activity) throw refuse("not_found", 404);
    await own(schema.people, personIds);

    const before = await tx
      .select()
      .from(schema.activityAttendance)
      .where(eq(schema.activityAttendance.activityId, id));
    await tx.delete(schema.activityAttendance).where(eq(schema.activityAttendance.activityId, id));
    // Mesma pessoa repetida na lista fica com o último papel informado.
    const unique = [...new Map(attendees.map((a) => [a.personId, a])).values()];
    if (unique.length) {
      await tx
        .insert(schema.activityAttendance)
        .values(unique.map((a) => ({ organizationId: orgId, activityId: id, personId: a.personId, role: a.role })));
    }
    await tx.update(schema.activities).set({ guestsCount, updatedAt: new Date() }).where(eq(schema.activities.id, id));
    await audit({
      entity: "activity_attendance",
      entityId: id,
      action: "update",
      before: {
        attendees: before.map((b) => ({ personId: b.personId, role: b.role })),
        guestsCount: activity.guestsCount,
      },
      after: { attendees: unique, guestsCount },
    });
  });
}

/** Excluir a atividade apaga a presença e desliga os lançamentos (eles continuam no Caixa). Com lançamento em mês fechado, não exclui. */
export async function removeActivity(actor: Actor, id: string) {
  await withEntries(actor, async (entries, { tx, orgId, audit }) => {
    const where = activityWhere(orgId, id);
    const [before] = await tx.select().from(schema.activities).where(where);
    if (!before) throw refuse("not_found", 404);
    await entries.unlink("activityId", before.id);
    const attendance = await tx
      .delete(schema.activityAttendance)
      .where(eq(schema.activityAttendance.activityId, before.id))
      .returning();
    await tx.delete(schema.activities).where(where);
    await audit({ entity: "activity", entityId: before.id, action: "delete", before: { ...before, attendance } });
  });
}
