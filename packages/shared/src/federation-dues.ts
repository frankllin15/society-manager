import type { Cents } from "./money";

// ACI (Anuidade por Contribuição Individual) paga à Federação.
// Base: só sócios ativos que contribuíram, ou todos os sócios ativos.
export type DuesBasis = "contributors" | "allActive";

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
  perMember: Cents;
  total: Cents;
}

export function calculateFederationDues(input: DuesInput): DuesResult {
  const memberCount = input.basis === "contributors" ? input.contributingMembers : input.activeMembers;
  // Arredonda por sócio e depois multiplica, como a diretoria calcula na mão.
  const perMember = Math.round((input.minimumWage * input.rateBps) / 10_000);
  return { memberCount, perMember, total: perMember * memberCount };
}
