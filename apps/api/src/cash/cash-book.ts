import { schema } from "@sm/db";
import { financialSummary, runningBalances, today } from "@sm/shared";
import { and, asc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { db } from "../platform/db";

// Saldo e resumo do Caixa num lugar só: Caixa, Início, ACI e Relatório leem daqui (ver Saldo e Data de corte no GLOSSARY.md).

/** Data de corte padrão: hoje no ano atual; 31/12 nos outros anos. */
export const defaultDate = (year: number) => (year === new Date().getFullYear() ? today() : `${year}-12-31`);

/** Lançamentos vivos do ano até a Data de corte, com o Saldo depois de cada um, o Saldo final e o resumo do período. */
export async function cashBook(orgId: string, { year, until = defaultDate(year) }: { year: number; until?: string }, q = db) {
  const E = schema.entries;
  const [rows, [socialYear]] = await Promise.all([
    q
      .select()
      .from(E)
      .where(and(eq(E.organizationId, orgId), isNull(E.deletedAt), gte(E.date, `${year}-01-01`), lte(E.date, until)))
      .orderBy(asc(E.date), asc(E.createdAt)),
    q
      .select({ openingBalance: schema.socialYears.openingBalance })
      .from(schema.socialYears)
      .where(and(eq(schema.socialYears.organizationId, orgId), eq(schema.socialYears.year, year))),
  ]);
  // Sem Parâmetros do ano não há Saldo inicial: conta zero e as telas avisam.
  const opening = socialYear?.openingBalance ?? 0;
  const balances = runningBalances(opening, rows);
  const summary = financialSummary(opening, rows);
  return {
    opening,
    openingSet: !!socialYear,
    until,
    rows: rows.map((r, i) => ({ ...r, balance: balances[i]! })),
    balance: summary.closing,
    summary,
  };
}

/** A tela do Caixa: o ano inteiro, com os lançamentos de data futura e os anexos de cada um. */
export async function cashYear(orgId: string, year: number) {
  const book = await cashBook(orgId, { year, until: `${year}-12-31` });
  const rows = book.rows;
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
  return {
    year,
    openingBalance: book.openingSet ? book.opening : null,
    rows: rows.map((r) => ({ ...r, attachments: byTransaction.get(r.id) ?? [] })),
  };
}
