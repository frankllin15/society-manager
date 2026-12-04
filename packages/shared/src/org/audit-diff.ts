// Leitura do histórico de alterações: o que mudou entre o antes e o depois de um registro.

export const auditEntityLabels = {
  entry: "Lançamento",
  attachment: "Comprovante",
  account: "Conta",
  person: "Pessoa",
  membership: "Vínculo de sócio",
  social_year: "Parâmetros do ano",
  mandate: "Diretoria",
  month_closing: "Fechamento de mês",
  aci_payment: "ACI",
  activity: "Atividade",
  activity_attendance: "Presença",
  council_grant: "Verba do Conselho",
  registration_link: "Link da ficha",
  annual_report_texts: "Textos do relatório",
  person_access: "Acesso ao sistema",
  person_donation: "Doações do ano",
  drive_connection: "Google Drive dos comprovantes",
  election: "Eleição",
} as const satisfies Record<string, string>;

/** O que pode aparecer no Histórico: só o que tem rótulo. */
export type AuditEntity = keyof typeof auditEntityLabels;

export const auditActionLabels: Record<string, string> = { create: "criou", update: "alterou", delete: "excluiu" };

// Campos técnicos que não interessam a quem lê o histórico.
const hidden = new Set(["id", "organizationId", "createdAt", "updatedAt", "createdBy", "transferId", "splitInto", "splitFrom", "ref"]);

type Json = Record<string, unknown> | null | undefined;

export interface FieldChange {
  field: string;
  before: unknown;
  after: unknown;
}

/** Campos que mudaram (em alterações) ou que foram preenchidos (em criações e exclusões). */
export function auditChanges(before: Json, after: Json): FieldChange[] {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  const changes: FieldChange[] = [];
  for (const field of keys) {
    if (hidden.has(field)) continue;
    const b = before?.[field] ?? null;
    const a = after?.[field] ?? null;
    if (JSON.stringify(b) === JSON.stringify(a)) continue;
    changes.push({ field, before: b, after: a });
  }
  return changes;
}

/** Nome legível do registro: descrição, nome, título ou finalidade, do depois ou do antes. */
export function auditSubject(before: Json, after: Json): string | null {
  for (const source of [after, before]) {
    for (const key of ["description", "fullName", "title", "purpose", "fileName", "email", "name"]) {
      const value = source?.[key];
      if (typeof value === "string" && value) return value;
    }
  }
  return null;
}
