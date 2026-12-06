import { schema } from "@sm/db";
import { finishedMonths, isTransfer, today } from "@sm/shared";
import { and, count, eq, isNull, or } from "drizzle-orm";
import { upcomingActivities } from "../activities/activities";
import { cashBook } from "../cash/cash-book";
import { feeOverview } from "../fees/fees";
import { db } from "../platform/db";

/** Tela Início: o que precisa de atenção, números do ano e primeiros passos de uma sociedade nova. */
export async function dashboard(orgId: string, year: number) {
  const now = today();

  const [
    yearRows,
    [accounts],
    [people],
    book,
    withReceipt,
    closings,
    [registrations],
    [aci],
    activities,
    fees,
    previous,
  ] = await Promise.all([
    db
      .select({ year: schema.socialYears.year, openingBalance: schema.socialYears.openingBalance })
      .from(schema.socialYears)
      .where(
        and(
          eq(schema.socialYears.organizationId, orgId),
          or(eq(schema.socialYears.year, year), eq(schema.socialYears.year, year + 1)),
        ),
      ),
    db.select({ n: count() }).from(schema.accounts).where(eq(schema.accounts.organizationId, orgId)),
    db.select({ n: count() }).from(schema.people).where(eq(schema.people.organizationId, orgId)),
    cashBook(orgId, { year }),
    db
      .selectDistinct({ id: schema.attachments.entryId })
      .from(schema.attachments)
      .where(eq(schema.attachments.organizationId, orgId)),
    db
      .select({ month: schema.monthClosings.month })
      .from(schema.monthClosings)
      .where(and(eq(schema.monthClosings.organizationId, orgId), eq(schema.monthClosings.year, year))),
    db
      .select({ n: count() })
      .from(schema.registrationRequests)
      .where(
        and(eq(schema.registrationRequests.organizationId, orgId), eq(schema.registrationRequests.status, "pending")),
      ),
    db
      .select({ id: schema.aciPayments.id })
      .from(schema.aciPayments)
      .where(
        and(
          eq(schema.aciPayments.organizationId, orgId),
          eq(schema.aciPayments.year, year),
          isNull(schema.aciPayments.undoneAt),
        ),
      ),
    upcomingActivities(orgId, 3),
    feeOverview(orgId, year),
    cashBook(orgId, { year: year - 1, until: `${year - 1}-12-31` }),
  ]);

  const params = yearRows.find((r) => r.year === year);
  // O saldo inicial do ano é o saldo final do anterior (quando o anterior foi usado no sistema).
  const previousClosing = previous.openingSet || previous.rows.length > 0 ? previous.balance : null;
  const closed = new Set(closings.map((cl) => cl.month));
  const hasReceipt = new Set(withReceipt.map((a) => a.id));
  // Até a Data de corte: no ano atual, lançamentos com data futura ainda não contam.
  const entries = book.rows;
  const { income, expense } = book.summary;
  // Primeiro passo de sociedade nova: além de quem criou, mais alguém na diretoria do ano.
  const [board] = await db
    .select({ n: count() })
    .from(schema.mandates)
    .where(and(eq(schema.mandates.organizationId, orgId), eq(schema.mandates.year, Number(now.slice(0, 4)))));

  return {
    year,
    setup: {
      hasParams: !!params,
      hasAccounts: accounts!.n > 0,
      // Quem criou a sociedade já entra no cadastro: a etapa só conta com mais alguém, como a diretoria.
      hasPeople: people!.n > 1,
      hasBoard: board!.n > 1,
      hasEntries: entries.length > 0,
    },
    numbers: { balance: book.balance, income, expense, collected: fees.collected },
    feeModel: fees.feeModel,
    attention: {
      pendingRegistrations: registrations!.n,
      overdueMembers: fees.rows.filter((r) => r.due > r.paidDue).length,
      // Só meses com lançamento: uma sociedade que começou a usar em outubro não é cobrada pelos meses anteriores.
      openMonths: finishedMonths(year, now).filter(
        (m) => !closed.has(m) && entries.some((t) => Number(t.date.slice(5, 7)) === m),
      ),
      expensesWithoutReceipt: entries.filter(
        (t) => t.direction === "out" && !isTransfer(t.category) && !hasReceipt.has(t.id),
      ).length,
      aciConfirmed: !!aci,
      openingMismatch:
        params && previousClosing !== null && params.openingBalance !== previousClosing
          ? { saved: params.openingBalance, previousClosing }
          : null,
      // Lembrete do próximo ano só no último trimestre do ano atual.
      // A partir de outubro (eleição), lembra de cadastrar o ano seguinte.
      nextYearParamsMissing:
        year === Number(now.slice(0, 4)) && Number(now.slice(5, 7)) >= 10 && !yearRows.some((r) => r.year === year + 1),
    },
    upcomingActivities: activities,
  };
}
