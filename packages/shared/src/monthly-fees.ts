import type { MembershipPeriod } from "./membership";
import type { FeeModel } from "./schemas";

/** Na anuidade, o pagamento do ano fica registrado como período 0 (em vez de um mês de 1 a 12). */
export const ANNUAL_PERIOD = 0;

export interface TypedMembership extends MembershipPeriod {
  type: "active" | "cooperating";
}

const monthStart = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}-01`;
const nextMonthStart = (year: number, month: number) => (month === 12 ? monthStart(year + 1, 1) : monthStart(year, month + 1));

/** Meses (1 a 12) em que a pessoa foi sócia ativa em algum dia: só nesses ela deve mensalidade. */
export function activeMonths(memberships: TypedMembership[], year: number): number[] {
  const months: number[] = [];
  for (let month = 1; month <= 12; month++) {
    const start = monthStart(year, month);
    const end = nextMonthStart(year, month);
    if (memberships.some((m) => m.type === "active" && m.enrolledAt < end && (m.leftAt === null || m.leftAt > start))) {
      months.push(month);
    }
  }
  return months;
}

export type FeeEngagement = "full" | "regular" | "partial" | "none";

export const feeEngagementLabels: Record<FeeEngagement, string> = {
  full: "Pagou todos os meses",
  // Faixas que não se somam: quem pagou todos os meses conta só em "full".
  regular: "Pagou metade ou mais (sem completar)",
  partial: "Pagou menos da metade",
  none: "Não pagou",
};

/** Mesmas faixas do relatório de 2025: integral, regular (50% ou mais), parcial e não pagante. */
export function feeEngagement(dueMonths: number, paidMonths: number): FeeEngagement | null {
  if (dueMonths === 0) return null;
  if (paidMonths >= dueMonths) return "full";
  if (paidMonths === 0) return "none";
  return paidMonths * 2 >= dueMonths ? "regular" : "partial";
}

/** Períodos que a pessoa pode pagar no ano: os meses em que foi ativa, ou a anuidade se foi ativa em algum mês. */
export function payablePeriods(model: FeeModel, active: number[]): number[] {
  if (model === "monthly") return active;
  if (model === "annual") return active.length ? [ANNUAL_PERIOD] : [];
  return [];
}

/** Períodos já vencidos até o mês de corte (a anuidade vence no primeiro mês ativo). */
export function duePeriods(model: FeeModel, active: number[], cutoffMonth: number): number[] {
  if (model === "monthly") return active.filter((m) => m <= cutoffMonth);
  if (model === "annual") return active.some((m) => m <= cutoffMonth) ? [ANNUAL_PERIOD] : [];
  return [];
}

const monthNames = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const periodLabel = (period: number) => (period === ANNUAL_PERIOD ? "anuidade" : monthNames[period - 1]!);
