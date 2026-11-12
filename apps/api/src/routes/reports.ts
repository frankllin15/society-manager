import { schema } from "@sm/db";
import { calculateFederationDues, duesBases, financialSummary, memberStatistics, membershipOn, reportTextsSchema } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, asc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { audit } from "../audit";
import { db } from "../db";
import type { TenantEnv } from "../tenancy";
import { aciBase, defaultDate } from "./aci";
import { grantsOfYear } from "./grants";
import { feeOverview } from "./monthly-fees";

const reportQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100), date: z.iso.date().optional() });
const yearParam = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

async function board(orgId: string, year: number) {
  return db
    .select({ role: schema.mandates.role, name: schema.authUsers.name, email: schema.authUsers.email })
    .from(schema.mandates)
    .innerJoin(schema.authUsers, eq(schema.authUsers.id, schema.mandates.userId))
    .where(and(eq(schema.mandates.organizationId, orgId), eq(schema.mandates.year, year)));
}

export const reportRoutes = new Hono<TenantEnv>()
  // Relatório anual: tudo calculado na data de corte, mais os textos livres salvos pela diretoria.
  .get("/annual", zValidator("query", reportQuery), async (c) => {
    const { orgId } = c.var;
    const { year } = c.req.valid("query");
    const date = c.req.valid("query").date ?? defaultDate(year);

    const [[org], currentBoard, electedBoard, people, memberships, activities, entries, fees, aci, aciPayments, [texts], grants] = await Promise.all([
      db.select({ name: schema.organizations.name }).from(schema.organizations).where(eq(schema.organizations.id, orgId)),
      board(orgId, year),
      board(orgId, year + 1),
      db.select().from(schema.people).where(eq(schema.people.organizationId, orgId)),
      db.select().from(schema.memberships).where(eq(schema.memberships.organizationId, orgId)),
      db
        .select()
        .from(schema.activities)
        .where(and(eq(schema.activities.organizationId, orgId), gte(schema.activities.startDate, `${year}-01-01`), lte(schema.activities.startDate, date)))
        .orderBy(asc(schema.activities.startDate)),
      db
        .select()
        .from(schema.transactions)
        .where(
          and(
            eq(schema.transactions.organizationId, orgId),
            isNull(schema.transactions.deletedAt),
            gte(schema.transactions.date, `${year}-01-01`),
            lte(schema.transactions.date, date),
          ),
        ),
      feeOverview(orgId, year, Number(date.slice(5, 7))),
      aciBase(orgId, year, date),
      db
        .select()
        .from(schema.aciPayments)
        .where(and(eq(schema.aciPayments.organizationId, orgId), eq(schema.aciPayments.year, year), eq(schema.aciPayments.status, "confirmed"))),
      db.select().from(schema.annualReportTexts).where(and(eq(schema.annualReportTexts.organizationId, orgId), eq(schema.annualReportTexts.year, year))),
      grantsOfYear(orgId, year, date),
    ]);

    const membershipsByPerson = Map.groupBy(memberships, (m) => m.personId);
    // O usuário do sistema só tem e-mail; o nome vem do cadastro de pessoas quando o e-mail bate.
    const nameByEmail = new Map(people.filter((p) => p.email).map((p) => [p.email!.toLowerCase(), p.fullName]));
    const withNames = (list: Awaited<ReturnType<typeof board>>) => list.map((m) => ({ ...m, name: nameByEmail.get(m.email.toLowerCase()) ?? m.name }));
    const personById = new Map(people.map((p) => [p.id, p]));
    const members = people.flatMap((p) => {
      const m = membershipOn(membershipsByPerson.get(p.id) ?? [], date);
      return m ? [{ ...p, type: m.type }] : [];
    });

    const attendance = activities.length
      ? await db.select().from(schema.activityAttendance).where(inArray(schema.activityAttendance.activityId, activities.map((a) => a.id)))
      : [];
    const attendanceByActivity = Map.groupBy(attendance, (a) => a.activityId);

    return c.json({
      organizationName: org?.name ?? "",
      year,
      date,
      board: withNames(currentBoard),
      electedBoard: withNames(electedBoard),
      activities: activities.map((a) => {
        const list = attendanceByActivity.get(a.id) ?? [];
        // Sócio ou não conforme o vínculo no dia da atividade.
        const isMember = (personId: string) => !!membershipOn(membershipsByPerson.get(personId) ?? [], a.startDate);
        const membersCount = list.filter((x) => isMember(x.personId)).length;
        return {
          ...a,
          speakers: list.filter((x) => x.role === "speaker").map((x) => personById.get(x.personId)?.fullName ?? ""),
          attendance: { members: membersCount, nonMembers: list.length - membersCount, guests: a.guestsCount, total: list.length + a.guestsCount },
        };
      }),
      statistics: memberStatistics(members, date),
      finance: financialSummary(aci.socialYear?.openingBalance ?? 0, entries),
      openingBalanceSet: aci.socialYear !== null,
      contributions: { feeModel: fees.feeModel, summary: fees.summary, collected: fees.collected, members: fees.rows.length },
      aci: {
        confirmed: aciPayments[0] ?? null,
        simulations: aci.socialYear
          ? Object.fromEntries(
              duesBases.map((basis) => [
                basis,
                calculateFederationDues({ basis, ...aci, minimumWage: aci.socialYear!.minimumWage, rateBps: aci.socialYear!.duesRateBps }),
              ]),
            )
          : null,
        rateBps: aci.socialYear?.duesRateBps ?? null,
        minimumWage: aci.socialYear?.minimumWage ?? null,
      },
      grants: grants.map((g) => ({ id: g.id, purpose: g.purpose, approvedOn: g.approvedOn, execution: g.execution })),
      texts: { goals: texts?.goals ?? null, closing: texts?.closing ?? null },
    });
  })

  .put("/annual/:year/texts", zValidator("param", yearParam), zValidator("json", reportTextsSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const { year } = c.req.valid("param");
    const input = c.req.valid("json");
    const row = await db.transaction(async (tx) => {
      const where = and(eq(schema.annualReportTexts.organizationId, orgId), eq(schema.annualReportTexts.year, year));
      const [before] = await tx.select().from(schema.annualReportTexts).where(where);
      const [row] = before
        ? await tx.update(schema.annualReportTexts).set({ ...input, updatedAt: new Date() }).where(where).returning()
        : await tx.insert(schema.annualReportTexts).values({ ...input, organizationId: orgId, year }).returning();
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "annual_report_texts", entityId: row!.id, action: before ? "update" : "create", before, after: row });
      return row!;
    });
    return c.json(row);
  });
