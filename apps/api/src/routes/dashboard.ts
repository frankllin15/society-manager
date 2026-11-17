import { schema } from "@sm/db";
import { isTransfer, summarize, today } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, asc, count, eq, gte, isNull, lt, or } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db } from "../db";
import type { TenantEnv } from "../tenancy";
import { feeOverview } from "./monthly-fees";

const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

/** Meses do ano que já terminaram: no ano atual, até o mês passado; em anos anteriores, todos. */
function finishedMonths(year: number, now = new Date()) {
  const last = year < now.getFullYear() ? 12 : year > now.getFullYear() ? 0 : now.getMonth();
  return Array.from({ length: last }, (_, i) => i + 1);
}

/** Tela Início: o que precisa de atenção, números do ano e primeiros passos de uma sociedade nova. */
export const dashboardRoutes = new Hono<TenantEnv>().get("/", zValidator("query", yearQuery), async (c) => {
  const { orgId } = c.var;
  const { year } = c.req.valid("query");
  const now = today();

  const [yearRows, [accounts], [people], transactions, withReceipt, closings, [registrations], [aci], activities, fees] = await Promise.all([
    db
      .select({ year: schema.socialYears.year, openingBalance: schema.socialYears.openingBalance })
      .from(schema.socialYears)
      .where(and(eq(schema.socialYears.organizationId, orgId), or(eq(schema.socialYears.year, year), eq(schema.socialYears.year, year + 1)))),
    db.select({ n: count() }).from(schema.accounts).where(eq(schema.accounts.organizationId, orgId)),
    db.select({ n: count() }).from(schema.people).where(eq(schema.people.organizationId, orgId)),
    db
      .select({
        id: schema.transactions.id,
        date: schema.transactions.date,
        direction: schema.transactions.direction,
        amount: schema.transactions.amount,
        thirdParty: schema.transactions.thirdParty,
        category: schema.transactions.category,
      })
      .from(schema.transactions)
      .where(
        and(
          eq(schema.transactions.organizationId, orgId),
          isNull(schema.transactions.deletedAt),
          gte(schema.transactions.date, `${year}-01-01`),
          lt(schema.transactions.date, `${year + 1}-01-01`),
        ),
      ),
    db.selectDistinct({ id: schema.attachments.transactionId }).from(schema.attachments).where(eq(schema.attachments.organizationId, orgId)),
    db.select({ month: schema.monthClosings.month }).from(schema.monthClosings).where(and(eq(schema.monthClosings.organizationId, orgId), eq(schema.monthClosings.year, year))),
    db
      .select({ n: count() })
      .from(schema.registrationRequests)
      .where(and(eq(schema.registrationRequests.organizationId, orgId), eq(schema.registrationRequests.status, "pending"))),
    db
      .select({ id: schema.aciPayments.id })
      .from(schema.aciPayments)
      .where(and(eq(schema.aciPayments.organizationId, orgId), eq(schema.aciPayments.year, year), isNull(schema.aciPayments.undoneAt))),
    db
      .select({
        id: schema.activities.id,
        title: schema.activities.title,
        startDate: schema.activities.startDate,
        endDate: schema.activities.endDate,
        location: schema.activities.location,
      })
      .from(schema.activities)
      .where(and(eq(schema.activities.organizationId, orgId), or(gte(schema.activities.startDate, now), gte(schema.activities.endDate, now))))
      .orderBy(asc(schema.activities.startDate))
      .limit(3),
    feeOverview(orgId, year),
  ]);

  const params = yearRows.find((r) => r.year === year);
  const closed = new Set(closings.map((cl) => cl.month));
  const hasReceipt = new Set(withReceipt.map((a) => a.id));
  // Saldo de hoje: no ano atual, só o que já aconteceu; lançamentos com data futura ainda não contam.
  const untilToday = transactions.filter((t) => t.date <= now);
  const balance = untilToday.reduce((acc, t) => acc + (t.direction === "in" ? t.amount : -t.amount), params?.openingBalance ?? 0);
  const { income, expense } = summarize(transactions);
  const thisYear = new Date().getFullYear();
  // Primeiro passo de sociedade nova: além de quem criou, mais alguém na diretoria do ano.
  const [board] = await db.select({ n: count() }).from(schema.mandates).where(and(eq(schema.mandates.organizationId, orgId), eq(schema.mandates.year, thisYear)));

  return c.json({
    year,
    setup: {
      hasParams: !!params,
      hasAccounts: accounts!.n > 0,
      hasPeople: people!.n > 0,
      hasBoard: board!.n > 1,
      hasTransactions: transactions.length > 0,
    },
    numbers: { balance, income, expense, collected: fees.collected },
    feeModel: fees.feeModel,
    attention: {
      pendingRegistrations: registrations!.n,
      overdueMembers: fees.rows.filter((r) => r.due > r.paidDue).length,
      // Só meses com lançamento: uma sociedade que começou a usar em outubro não é cobrada pelos meses anteriores.
      openMonths: finishedMonths(year).filter((m) => !closed.has(m) && transactions.some((t) => Number(t.date.slice(5, 7)) === m)),
      expensesWithoutReceipt: transactions.filter((t) => t.direction === "out" && !isTransfer(t.category) && !hasReceipt.has(t.id)).length,
      aciConfirmed: !!aci,
      // Lembrete do próximo ano só no último trimestre do ano atual.
      nextYearParamsMissing: year === thisYear && new Date().getMonth() >= 9 && !yearRows.some((r) => r.year === year + 1),
    },
    upcomingActivities: activities,
  });
});
