import { monthNames } from "../format";
import type { FeeModel } from "../org/schemas";
import type { MembershipPeriod } from "../people/membership";

/** Na anuidade, o pagamento do ano fica registrado como período 0 (em vez de um mês de 1 a 12). */
export const ANNUAL_PERIOD = 0;

export interface TypedMembership extends MembershipPeriod {
  type: "active" | "cooperating";
}

const monthStart = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}-01`;
const nextMonthStart = (year: number, month: number) =>
  month === 12 ? monthStart(year + 1, 1) : monthStart(year, month + 1);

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

const short = (month: number) => monthNames[month - 1]!.slice(0, 3).toLowerCase();

/** "jan" e "anuidade"; com o ano, "jan/2026" e "anuidade 2026". */
export const periodLabel = (period: number, year?: number) =>
  period === ANNUAL_PERIOD
    ? year
      ? `anuidade ${year}`
      : "anuidade"
    : year
      ? `${short(period)}/${year}`
      : short(period);

/** Os Períodos do modelo: os 12 meses, a anuidade ou nenhum. */
export const feePeriods = (model: FeeModel): number[] =>
  model === "monthly" ? Array.from({ length: 12 }, (_, i) => i + 1) : model === "annual" ? [ANNUAL_PERIOD] : [];

export type FeePeriodState = "paid" | "not_member" | "overdue" | "upcoming";

/**
 * Contribuições de uma pessoa no ano: o estado de cada Período, os Em aberto, os Vencidos e a Adimplência.
 * paid: Período → lançamento que o pagou. cutoffMonth: até que mês já venceu (0 = nada vencido).
 */
export function feeYear(input: {
  model: FeeModel;
  activeMonths: number[];
  paid: Record<number, string>;
  cutoffMonth: number;
}) {
  const { model, activeMonths: active, paid, cutoffMonth } = input;
  const payable = payablePeriods(model, active);
  const due = duePeriods(model, active, cutoffMonth);
  const paidDue = due.filter((p) => paid[p]).length;
  const state = (p: number): FeePeriodState =>
    paid[p] ? "paid" : !payable.includes(p) ? "not_member" : due.includes(p) ? "overdue" : "upcoming";
  return {
    periods: feePeriods(model).map((p) => ({ period: p, state: state(p), entryId: paid[p] ?? null })),
    open: payable.filter((p) => !paid[p]),
    due: due.length,
    paidDue,
    engagement: feeEngagement(due.length, paidDue),
  };
}

/** Valor sugerido de um pagamento: valor do Período × Períodos × pessoas. */
export const suggestedFee = (fee: number | null, periods: number, payers: number) => (fee ?? 0) * periods * payers;
