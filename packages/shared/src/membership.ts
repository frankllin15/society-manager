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

/** Data de hoje no fuso local, no formato do banco (AAAA-MM-DD). */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
