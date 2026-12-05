import type { Cents } from "../money";

export interface CashEntry {
  date: string;
  direction: "in" | "out";
  amount: Cents;
  thirdParty: boolean;
  category?: string;
}

/** Transferência entre contas: muda onde o dinheiro está, não quanto a sociedade tem. */
export const isTransfer = (category?: string) => category === "transfer_in" || category === "transfer_out";

/** Saldo após cada lançamento, na ordem recebida, partindo do saldo inicial. */
export function runningBalances(opening: Cents, entries: CashEntry[]): Cents[] {
  let balance = opening;
  return entries.map((e) => (balance += e.direction === "in" ? e.amount : -e.amount));
}

/** Entra no resultado da sociedade: dinheiro de terceiros e transferências entram no saldo, mas não no resultado. */
export const countsInResult = (e: CashEntry) => !e.thirdParty && !isTransfer(e.category);

/** Entradas, saídas e resultado, como o total do Caixa na tela. */
export function summarize(entries: CashEntry[]) {
  let income = 0;
  let expense = 0;
  for (const e of entries) {
    if (!countsInResult(e)) continue;
    if (e.direction === "in") income += e.amount;
    else expense += e.amount;
  }
  return { income, expense, result: income - expense };
}

export interface ReportEntry extends CashEntry {
  category: string;
}

/**
 * Resumo financeiro do período: receitas e despesas por categoria e por mês, sem transferências
 * e com o dinheiro de terceiros à parte. O saldo final considera tudo o que passou pelas contas.
 */
export function financialSummary(opening: Cents, entries: ReportEntry[]) {
  const byCategory = new Map<string, { category: string; direction: "in" | "out"; total: Cents }>();
  const byMonth = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, income: 0, expense: 0 }));
  const thirdParty = { income: 0, expense: 0 };
  let income = 0;
  let expense = 0;
  let movement = 0;

  for (const e of entries) {
    movement += e.direction === "in" ? e.amount : -e.amount;
    if (!countsInResult(e)) {
      // Dinheiro de terceiros fica à parte; transferência só muda o dinheiro de conta.
      if (!isTransfer(e.category)) thirdParty[e.direction === "in" ? "income" : "expense"] += e.amount;
      continue;
    }
    const key = `${e.direction}:${e.category}`;
    const row = byCategory.get(key) ?? { category: e.category, direction: e.direction, total: 0 };
    row.total += e.amount;
    byCategory.set(key, row);
    const month = byMonth[Number(e.date.slice(5, 7)) - 1]!;
    if (e.direction === "in") {
      income += e.amount;
      month.income += e.amount;
    } else {
      expense += e.amount;
      month.expense += e.amount;
    }
  }

  return {
    opening,
    income,
    expense,
    result: income - expense,
    thirdParty,
    closing: opening + movement,
    byCategory: [...byCategory.values()].sort((a, b) =>
      a.direction === b.direction ? b.total - a.total : a.direction === "in" ? -1 : 1,
    ),
    byMonth: byMonth.map((m) => ({ ...m, result: m.income - m.expense })),
  };
}

const monthOf = (date: string) => Number(date.slice(5, 7));
const firstDay = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}-01`;

/** Período do Caixa: um mês (1 a 12) do ano ou o ano todo (month null). */
export interface CashPeriodKey {
  year: number;
  month: number | null;
}

/** Data sugerida para um Lançamento novo: hoje, se o período mostrado contém hoje; senão, o primeiro dia do período. */
export function defaultEntryDate({ year, month }: CashPeriodKey, today: string): string {
  const containsToday = Number(today.slice(0, 4)) === year && (month === null || monthOf(today) === month);
  return containsToday ? today : firstDay(year, month ?? 1);
}

/**
 * O Caixa de um período, a partir do ano inteiro (linhas em ordem, cada uma com o Saldo depois dela):
 * as linhas do período, Saldo anterior e final, totais e o Fechamento de mês.
 */
export function cashPeriod<T extends CashEntry & { balance: Cents }>(
  book: { rows: T[]; openingBalance: Cents | null },
  closedMonths: ReadonlySet<number>,
  period: CashPeriodKey,
  today: string,
) {
  const { year, month } = period;
  const rows = month === null ? book.rows : book.rows.filter((r) => monthOf(r.date) === month);
  // Sem Saldo inicial cadastrado, os saldos partem de zero (a tela avisa).
  const opening = book.rows.findLast((r) => r.date < firstDay(year, month ?? 1))?.balance ?? book.openingBalance ?? 0;
  const closed = month !== null && closedMonths.has(month);
  return {
    rows,
    /** Saldo anterior: o Saldo depois da última linha antes do período; sem nenhuma, o Saldo inicial. */
    opening,
    /** Saldo final: o da última linha do período; sem nenhuma, o anterior. */
    closing: rows.at(-1)?.balance ?? opening,
    totals: summarize(rows),
    /** O mês mostrado está fechado: nada se lança nele. */
    closed,
    /** O mês do lançamento está fechado: ele não muda. */
    isLocked: (date: string) => closedMonths.has(monthOf(date)),
    newEntryDate: defaultEntryDate(period, today),
  };
}
