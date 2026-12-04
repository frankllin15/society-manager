import { isTransfer } from "../cash/cash-book";
import type { Cents } from "../money";

export interface FundingEntry {
  direction: "in" | "out";
  amount: Cents;
  category: string;
  thirdParty: boolean;
  grantId: string | null;
}

/**
 * De onde veio o dinheiro de uma atividade. Gastos ligados a verba = pagos pela verba.
 * Os demais gastos são cobertos primeiro pelas entradas da atividade que não são de verba
 * (inscrições, ofertas); o que faltar saiu do caixa da sociedade.
 * Sobras por origem: das entradas próprias e da verba recebida nesta atividade e não gasta.
 * ownLeftover + grantLeftover − paidBySocietyCash = resultado da atividade.
 */
export function activityFunding(entries: FundingEntry[]) {
  let paidByGrant = 0;
  let otherExpenses = 0;
  let ownIncome = 0;
  let grantIncome = 0;
  for (const e of entries) {
    if (e.thirdParty || isTransfer(e.category)) continue;
    if (e.direction === "out") {
      if (e.grantId) paidByGrant += e.amount;
      else otherExpenses += e.amount;
    } else if (e.grantId) grantIncome += e.amount;
    else ownIncome += e.amount;
  }
  const paidByOwnIncome = Math.min(otherExpenses, ownIncome);
  return {
    expenses: paidByGrant + otherExpenses,
    paidByGrant,
    paidByOwnIncome,
    paidBySocietyCash: otherExpenses - paidByOwnIncome,
    ownLeftover: ownIncome - paidByOwnIncome,
    // Negativo: parte da verba gasta aqui foi recebida em lançamento não ligado a esta atividade.
    grantLeftover: grantIncome - paidByGrant,
  };
}
