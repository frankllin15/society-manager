// Rol de sócios: quem é Sócio, e de que tipo, numa data. Recebe os Vínculos da Sociedade e responde em memória.

import { activeMonths } from "../fees/contributions";
import { type MembershipPeriod, membershipOn } from "./membership";
import type { MembershipType } from "./schemas";
export interface RollMembership extends MembershipPeriod {
  personId: string;
  type: MembershipType;
}

export function membershipRoll(memberships: RollMembership[]) {
  const byPerson = Map.groupBy(memberships, (m) => m.personId);
  const history = (personId: string) => byPerson.get(personId) ?? [];
  /** Tipo do Vínculo de cada Sócio na data; quem não é Sócio nela fica de fora. */
  const typesOn = (date: string) => {
    const types: Record<string, MembershipType> = {};
    for (const [personId, h] of byPerson) {
      const m = membershipOn(h, date);
      if (m) types[personId] = m.type;
    }
    return types;
  };
  return {
    /** Tipo do Vínculo da pessoa na data; null quando ela não é Sócio nela. */
    typeOn: (personId: string, date: string): MembershipType | null =>
      membershipOn(history(personId), date)?.type ?? null,
    typesOn,
    /** Sócios ativos na data. */
    activeOn: (date: string) =>
      new Set(
        Object.entries(typesOn(date))
          .filter(([, t]) => t === "active")
          .map(([id]) => id),
      ),
    /** Primeiro arrolamento da pessoa (o "sócio desde" mais antigo); null para quem nunca foi Sócio. */
    firstEnrolled: (personId: string): string | null =>
      history(personId).reduce<string | null>((min, m) => (!min || m.enrolledAt < min ? m.enrolledAt : min), null),
    /** Meses (1 a 12) do ano em que a pessoa foi Sócio ativo em algum dia. */
    activeMonths: (personId: string, year: number) => activeMonths(history(personId), year),
  };
}
export type MembershipRoll = ReturnType<typeof membershipRoll>;
