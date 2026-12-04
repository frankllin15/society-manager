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
    byCategory: [...byCategory.values()].sort((a, b) => (a.direction === b.direction ? b.total - a.total : a.direction === "in" ? -1 : 1)),
    byMonth: byMonth.map((m) => ({ ...m, result: m.income - m.expense })),
  };
}
