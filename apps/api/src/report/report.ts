import { schema } from "@sm/db";
import { cutoffDate, memberStatistics, type ReportTextsInput, today } from "@sm/shared";
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { aciBase, aciSimulations } from "../aci/aci";
import { boardOfYear } from "../board/board";
import { cashBook } from "../cash/cash-book";
import { feeOverview } from "../fees/fees";
import { grantsOfYear } from "../grants/grants";
import { roll } from "../people/roll";
import { db } from "../platform/db";
import { type Actor, orgWrite } from "../platform/org-write";

// Relatório anual: tudo calculado na Data de corte, mais os textos livres salvos pela diretoria.

// Nome do cadastro; quem foi incluído só pelo e-mail aparece pelo e-mail.
async function board(orgId: string, year: number) {
  return (await boardOfYear(orgId, year)).map((m) => ({ role: m.role, name: m.personName ?? m.name ?? "" }));
}

export async function annualReport(orgId: string, year: number, date = cutoffDate(year, today())) {
  const [[org], currentBoard, electedBoard, people, rol, activities, book, fees, aci, aciPayments, [texts], grants] =
    await Promise.all([
      db
        .select({ name: schema.organizations.name })
        .from(schema.organizations)
        .where(eq(schema.organizations.id, orgId)),
      board(orgId, year),
      board(orgId, year + 1),
      db.select().from(schema.people).where(eq(schema.people.organizationId, orgId)),
      roll(orgId),
      db
        .select()
        .from(schema.activities)
        .where(
          and(
            eq(schema.activities.organizationId, orgId),
            gte(schema.activities.startDate, `${year}-01-01`),
            lte(schema.activities.startDate, date),
          ),
        )
        .orderBy(asc(schema.activities.startDate)),
      cashBook(orgId, { year, until: date }),
      feeOverview(orgId, year, Number(date.slice(5, 7))),
      aciBase(orgId, year, date),
      db
        .select()
        .from(schema.aciPayments)
        .where(
          and(
            eq(schema.aciPayments.organizationId, orgId),
            eq(schema.aciPayments.year, year),
            eq(schema.aciPayments.status, "confirmed"),
          ),
        ),
      db
        .select()
        .from(schema.annualReportTexts)
        .where(and(eq(schema.annualReportTexts.organizationId, orgId), eq(schema.annualReportTexts.year, year))),
      grantsOfYear(orgId, year, date),
    ]);

  const personById = new Map(people.map((p) => [p.id, p]));
  const members = people.flatMap((p) => {
    const type = rol.typeOn(p.id, date);
    return type ? [{ ...p, type }] : [];
  });

  const attendance = activities.length
    ? await db
        .select()
        .from(schema.activityAttendance)
        .where(
          inArray(
            schema.activityAttendance.activityId,
            activities.map((a) => a.id),
          ),
        )
    : [];
  const attendanceByActivity = Map.groupBy(attendance, (a) => a.activityId);
  // Encontros das recorrentes até a Data de corte: quantos e a média de presentes.
  const meetings = activities.length
    ? await db
        .select()
        .from(schema.activityMeetings)
        .where(
          and(
            inArray(
              schema.activityMeetings.activityId,
              activities.map((a) => a.id),
            ),
            lte(schema.activityMeetings.date, date),
          ),
        )
    : [];
  const meetingsByActivity = Map.groupBy(meetings, (m) => m.activityId);

  return {
    organizationName: org?.name ?? "",
    year,
    date,
    board: currentBoard,
    electedBoard,
    activities: activities.map((a) => {
      const list = attendanceByActivity.get(a.id) ?? [];
      // Sócio ou não conforme o vínculo no dia da atividade.
      const isMember = (personId: string) => !!rol.typeOn(personId, a.startDate);
      const membersCount = list.filter((x) => isMember(x.personId)).length;
      const met = meetingsByActivity.get(a.id) ?? [];
      return {
        ...a,
        meetings: met.length
          ? { count: met.length, average: Math.round(met.reduce((s, m) => s + m.attendees, 0) / met.length) }
          : null,
        speakers: list.filter((x) => x.role === "speaker").map((x) => personById.get(x.personId)?.fullName ?? ""),
        attendance: {
          members: membersCount,
          nonMembers: list.length - membersCount,
          guests: a.guestsCount,
          total: list.length + a.guestsCount,
        },
      };
    }),
    statistics: memberStatistics(members, date),
    finance: book.summary,
    openingBalanceSet: book.openingSet,
    contributions: {
      feeModel: fees.feeModel,
      summary: fees.summary,
      collected: fees.collected,
      members: fees.rows.length,
    },
    aci: {
      confirmed: aciPayments[0] ?? null,
      simulations: aciSimulations(aci).simulations,
      rateBps: aci.socialYear?.duesRateBps ?? null,
      minimumWage: aci.socialYear?.minimumWage ?? null,
    },
    grants: grants.map((g) => ({ id: g.id, purpose: g.purpose, approvedOn: g.approvedOn, execution: g.execution })),
    texts: { goals: texts?.goals ?? null, closing: texts?.closing ?? null },
  };
}

export async function saveReportTexts(actor: Actor, year: number, input: ReportTextsInput) {
  return orgWrite(actor, async ({ tx, orgId, audit }) => {
    const where = and(eq(schema.annualReportTexts.organizationId, orgId), eq(schema.annualReportTexts.year, year));
    const [before] = await tx.select().from(schema.annualReportTexts).where(where);
    const [row] = before
      ? await tx
          .update(schema.annualReportTexts)
          .set({ ...input, updatedAt: new Date() })
          .where(where)
          .returning()
      : await tx
          .insert(schema.annualReportTexts)
          .values({ ...input, organizationId: orgId, year })
          .returning();
    await audit({
      entity: "annual_report_texts",
      entityId: row!.id,
      action: before ? "update" : "create",
      before,
      after: row,
    });
    return row!;
  });
}
