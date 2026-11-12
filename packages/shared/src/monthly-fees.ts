import type { MembershipPeriod } from "./membership";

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
  regular: "Pagou metade ou mais",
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
