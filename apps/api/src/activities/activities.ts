import { schema } from "@sm/db";
import {
  type ActivityInput,
  type AttendanceInput,
  activityFunding,
  type MeetingsInput,
  nextOccurrence,
  occursOn,
  summarize,
  today,
} from "@sm/shared";
import { and, asc, count, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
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
  const meetings = ids.length
    ? await db
        .select({
          activityId: schema.activityMeetings.activityId,
          count: count(),
          total: sql<number>`sum(${schema.activityMeetings.attendees})::int`,
        })
        .from(schema.activityMeetings)
        .where(inArray(schema.activityMeetings.activityId, ids))
        .groupBy(schema.activityMeetings.activityId)
    : [];
  const named = new Map(attendance.map((a) => [a.activityId, a.total]));
  const met = new Map(meetings.map((m) => [m.activityId, m]));
  return activities.map((a) => {
    const m = met.get(a.id);
    return {
      ...a,
      attendeesCount: (named.get(a.id) ?? 0) + a.guestsCount,
      // Recorrente: encontros com presença registrada e a média de presentes.
      meetings: m ? { count: m.count, average: Math.round(m.total / m.count) } : null,
    };
  });
}

/** Próximas atividades: as que ainda vão acontecer ou estão acontecendo; a recorrente aparece pelo próximo encontro. */
export async function upcomingActivities(orgId: string, limit: number) {
  const now = today();
  const A = schema.activities;
  const rows = await db
    .select({
      id: A.id,
      title: A.title,
      startDate: A.startDate,
      endDate: A.endDate,
      startTime: A.startTime,
      location: A.location,
      recurring: A.recurring,
    })
    .from(A)
    .where(
      and(
        eq(A.organizationId, orgId),
        or(
          gte(A.startDate, now),
          gte(A.endDate, now),
          and(eq(A.recurring, true), gte(A.startDate, `${now.slice(0, 4)}-01-01`)),
        ),
      ),
    );
  return rows
    .flatMap((a) => {
      const nextDate = nextOccurrence(a, now);
      return nextDate ? [{ ...a, nextDate }] : [];
    })
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate) || (a.startTime ?? "").localeCompare(b.startTime ?? ""))
    .slice(0, limit);
}

export async function activityDetail(orgId: string, id: string) {
  const [activity] = await db.select().from(schema.activities).where(activityWhere(orgId, id));
  if (!activity) throw refuse("not_found", 404);
  const [attendance, members, entries, meetings] = await Promise.all([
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
    db
      .select({ date: schema.activityMeetings.date, attendees: schema.activityMeetings.attendees })
      .from(schema.activityMeetings)
      .where(eq(schema.activityMeetings.activityId, id))
      .orderBy(asc(schema.activityMeetings.date)),
  ]);
  // Situação de cada participante no dia da atividade, para o relatório separar sócios de não sócios.
  return {
    ...activity,
    attendees: attendance.map((a) => ({ ...a, membershipType: members.typeOn(a.personId, activity.startDate) })),
    // Rol no dia da atividade: a tela de presença marca sócio e não sócio por ele, como o relatório.
    memberTypes: members.typesOn(activity.startDate),
    entries,
    meetings,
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

/** Troca a contagem de presentes dos encontros da recorrente; só dias de encontro que já chegaram. */
export async function setMeetings(actor: Actor, id: string, { meetings }: MeetingsInput) {
  await orgWrite(actor, async ({ tx, orgId, audit }) => {
    const [activity] = await tx.select().from(schema.activities).where(activityWhere(orgId, id));
    if (!activity) throw refuse("not_found", 404);
    const now = today();
    if (meetings.some((m) => !occursOn(activity, m.date) || m.date > now)) throw refuse("not_a_meeting_date", 400);
    const unique = [...new Map(meetings.map((m) => [m.date, m])).values()];
    const before = await tx
      .delete(schema.activityMeetings)
      .where(eq(schema.activityMeetings.activityId, id))
      .returning({ date: schema.activityMeetings.date, attendees: schema.activityMeetings.attendees });
    if (unique.length)
      await tx
        .insert(schema.activityMeetings)
        .values(unique.map((m) => ({ organizationId: orgId, activityId: id, ...m })));
    await audit({
      entity: "activity_meetings",
      entityId: id,
      action: "update",
      before: { meetings: before, title: activity.title },
      after: { meetings: unique, title: activity.title },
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
    const meetings = await tx
      .delete(schema.activityMeetings)
      .where(eq(schema.activityMeetings.activityId, before.id))
      .returning();
    await tx.delete(schema.activities).where(where);
    await audit({
      entity: "activity",
      entityId: before.id,
      action: "delete",
      before: { ...before, attendance, meetings },
    });
  });
}
