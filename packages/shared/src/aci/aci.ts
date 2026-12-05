import type { Cents } from "../money";

// ACI (Anuidade por Contribuição Individual) paga à Federação.
// Base: só sócios ativos que contribuíram, ou todos os sócios ativos.
export const duesBases = ["contributors", "allActive"] as const;
export type DuesBasis = (typeof duesBases)[number];
export const duesBasisLabels: Record<DuesBasis, string> = {
  contributors: "Só sócios ativos que contribuíram",
  allActive: "Todos os sócios ativos",
};

export interface DuesInput {
  basis: DuesBasis;
  activeMembers: number;
  contributingMembers: number;
  minimumWage: Cents;
  /** Percentual do salário mínimo por sócio, em pontos-base (2% = 200). */
  rateBps: number;
}

export interface DuesResult {
  memberCount: number;
  /** Valor por sócio antes do arredondamento (em centavos), só para exibição. */
  exactPerMember: Cents;
  perMember: Cents;
  total: Cents;
}

/** Valor por sócio da ACI (e da Anuidade): % do salário mínimo, arredondado ao real mais próximo. */
export const perMemberDues = (minimumWage: number, rateBps: number) =>
  Math.round((minimumWage * rateBps) / 10_000 / 100) * 100;

export function calculateFederationDues(input: DuesInput): DuesResult {
  const memberCount = input.basis === "contributors" ? input.contributingMembers : input.activeMembers;
  const exact = (input.minimumWage * input.rateBps) / 10_000;
  // Regra da ACI: arredonda o valor por sócio ao real mais próximo (R$ 32,42 → R$ 32,00; R$ 32,50 → R$ 33,00) e depois multiplica.
  const perMember = perMemberDues(input.minimumWage, input.rateBps);
  return { memberCount, exactPerMember: Math.round(exact), perMember, total: perMember * memberCount };
}
