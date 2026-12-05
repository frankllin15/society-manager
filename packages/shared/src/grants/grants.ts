import type { Cents } from "../money";

export interface GrantEntry {
  direction: "in" | "out";
  category: string;
  amount: Cents;
}

/**
 * Execução de uma verba a partir dos lançamentos ligados: entrada = recebido do Conselho,
 * "Devolução ao Conselho" = devolvido, qualquer outra saída = gasto.
 */
export function grantExecution(approved: Cents, entries: GrantEntry[]) {
  let received = 0;
  let spent = 0;
  let returned = 0;
  for (const e of entries) {
    if (e.direction === "in") received += e.amount;
    else if (e.category === "council_refund") returned += e.amount;
    else spent += e.amount;
  }
  return {
    approved,
    received,
    spent,
    returned,
    toReceive: Math.max(approved - received, 0),
    balance: received - spent - returned,
  };
}
