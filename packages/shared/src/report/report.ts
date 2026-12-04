import { isTransfer, type CashEntry } from "../cash/cash-book";
import type { Cents } from "../money";
import { educationBand, type EducationLevel } from "../people/schemas";

/** Faixas etárias do relatório anual (idade na data de corte). */
export const ageBands = ["até 19", "20 a 24", "25 a 29", "30 a 34", "35 ou mais", "sem data de nascimento"] as const;
export type AgeBand = (typeof ageBands)[number];

export function ageOn(birthDate: string, date: string): number {
  const [by, bm, bd] = birthDate.split("-").map(Number) as [number, number, number];
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

function ageBand(birthDate: string | null, date: string): AgeBand {
  if (!birthDate) return "sem data de nascimento";
  const age = ageOn(birthDate, date);
  if (age <= 19) return "até 19";
  if (age <= 24) return "20 a 24";
  if (age <= 29) return "25 a 29";
  if (age <= 34) return "30 a 34";
  return "35 ou mais";
}

export interface MemberProfile {
  type: "active" | "cooperating";
  birthDate: string | null;
  sex: string | null;
  maritalStatus: string | null;
  education: string | null;
  hasChildren: boolean | null;
}

const tally = (values: string[]) => {
  const out: Record<string, number> = {};
  for (const v of values) out[v] = (out[v] ?? 0) + 1;
  return out;
};

/** Estatística dos sócios na data de corte. Campos vazios entram como "unknown" para o total sempre bater. */
export function memberStatistics(members: MemberProfile[], date: string) {
  return {
    total: members.length,
    byType: tally(members.map((m) => m.type)),
    bySex: tally(members.map((m) => m.sex ?? "unknown")),
    byAge: tally(members.map((m) => ageBand(m.birthDate, date))),
    byMaritalStatus: tally(members.map((m) => m.maritalStatus ?? "unknown")),
    byEducation: tally(members.map((m) => (m.education ? (educationBand[m.education as EducationLevel] ?? "unknown") : "unknown"))),
    byChildren: tally(members.map((m) => (m.hasChildren === null ? "unknown" : m.hasChildren ? "yes" : "no"))),
  };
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
    if (isTransfer(e.category)) continue;
    if (e.thirdParty) {
      thirdParty[e.direction === "in" ? "income" : "expense"] += e.amount;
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
