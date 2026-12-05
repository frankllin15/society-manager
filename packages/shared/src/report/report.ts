import { type EducationLevel, educationBand } from "../people/schemas";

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
    byEducation: tally(
      members.map((m) => (m.education ? (educationBand[m.education as EducationLevel] ?? "unknown") : "unknown")),
    ),
    byChildren: tally(members.map((m) => (m.hasChildren === null ? "unknown" : m.hasChildren ? "yes" : "no"))),
  };
}
