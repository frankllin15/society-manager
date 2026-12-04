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

/** Entradas, saídas e resultado. Dinheiro de terceiros e transferências entram no saldo, mas não no resultado. */
export function summarize(entries: CashEntry[]) {
  let income = 0;
  let expense = 0;
  for (const e of entries) {
    if (e.thirdParty || isTransfer(e.category)) continue;
    if (e.direction === "in") income += e.amount;
    else expense += e.amount;
  }
  return { income, expense, result: income - expense };
}
