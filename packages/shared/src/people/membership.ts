// Um vínculo vale de enrolledAt (inclusive) até leftAt (exclusive): quem muda de tipo no dia D
// tem o vínculo antigo encerrado em D e o novo começando em D, sem sobreposição.
export interface MembershipPeriod {
  enrolledAt: string;
  leftAt: string | null;
}

export function membershipOn<T extends MembershipPeriod>(memberships: T[], date: string): T | undefined {
  return memberships.find((m) => m.enrolledAt <= date && (m.leftAt === null || date < m.leftAt));
}

export function openMembership<T extends MembershipPeriod>(memberships: T[]): T | undefined {
  return memberships.find((m) => m.leftAt === null);
}

/** Arrolar ou mudar de tipo na data: o que fazer com o histórico de Vínculos da pessoa. */
export type MembershipChange<T> =
  | { kind: "refuse"; code: "membership_unchanged" | "membership_date_conflict" }
  /** No mesmo dia do início do Vínculo aberto é correção do tipo, não um novo período (evita um Vínculo de zero dias). */
  | { kind: "fix"; open: T }
  /** Encerra o Vínculo aberto na data, se houver, e abre um novo nela. */
  | { kind: "open"; close: T | undefined };

export function membershipChange<T extends MembershipPeriod & { type: string }>(history: T[], type: string, date: string): MembershipChange<T> {
  const open = openMembership(history);
  if (open?.type === type) return { kind: "refuse", code: "membership_unchanged" };
  // O histórico não se reescreve: a data não pode cair antes de um período já registrado.
  if (history.some((m) => m.enrolledAt > date || (m.leftAt !== null && m.leftAt > date))) return { kind: "refuse", code: "membership_date_conflict" };
  if (open && open.enrolledAt === date) return { kind: "fix", open };
  return { kind: "open", close: open };
}

/** Desarrolar na data: encerra o Vínculo aberto, que precisa ter começado antes. */
export function membershipLeave<T extends MembershipPeriod>(
  history: T[],
  date: string,
): { kind: "refuse"; code: "not_found" | "membership_date_conflict" } | { kind: "close"; open: T } {
  const open = openMembership(history);
  if (!open) return { kind: "refuse", code: "not_found" };
  if (date <= open.enrolledAt) return { kind: "refuse", code: "membership_date_conflict" };
  return { kind: "close", open };
}

/** Data de hoje no fuso local, no formato do banco (AAAA-MM-DD). */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
