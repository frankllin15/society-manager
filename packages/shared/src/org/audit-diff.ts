import { duesBasisLabels } from "../aci/aci";
import { roleLabels } from "../board/schemas";
import { accountKindLabels, entryCategories } from "../cash/schemas";
import { formatDate } from "../format";
import { formatBRL, formatPercent } from "../money";
import {
  churchOfficerLabels,
  donationKindLabels,
  donorRegistryLabels,
  educationLabels,
  maritalStatusLabels,
  membershipTypeLabels,
  sexLabels,
} from "../people/schemas";
import { feeModelLabels } from "./schemas";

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
  custom_category: "Categoria própria",
  activity: "Atividade",
  activity_attendance: "Presença",
  activity_meetings: "Encontros da atividade",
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
const hidden = new Set([
  ...["id", "organizationId", "createdAt", "updatedAt", "createdBy", "transferId", "splitInto", "splitFrom", "ref"],
  // Quem e quando já aparecem na linha do Histórico; origem e ligações internas não dizem nada a quem lê.
  ...["userId", "origin", "closedBy", "closedAt", "entryId", "undoneBy", "undoneAt", "provider", "contentType", "size"],
]);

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
    for (const key of ["description", "fullName", "title", "purpose", "fileName", "name", "email"]) {
      const value = source?.[key];
      if (typeof value === "string" && value) return value;
    }
  }
  return null;
}

/** Rótulo de cada campo que o Histórico mostra; campo sem rótulo não aparece. */
export const auditFieldLabels: Record<string, string> = {
  amount: "Valor",
  date: "Data",
  description: "Descrição",
  category: "Categoria",
  accountId: "Conta",
  personId: "Pessoa",
  activityId: "Atividade",
  grantId: "Verba",
  thirdParty: "Terceiros",
  deletedAt: "Excluído em",
  archivedAt: "Desativada em",
  customCategoryId: "Categoria própria",
  direction: "Entrada/saída",
  fullName: "Nome",
  email: "E-mail",
  phone: "Telefone",
  birthDate: "Nascimento",
  sex: "Sexo",
  maritalStatus: "Estado civil",
  education: "Escolaridade",
  hasChildren: "Tem filhos",
  childrenCount: "Quantos filhos",
  address: "Endereço",
  profession: "Profissão",
  church: "Igreja",
  churchRole: "Cargo na igreja",
  umpRole: "Cargo na UMP",
  churchOfficer: "Oficial da igreja",
  registeredDonor: "Doador cadastrado",
  items: "Doações",
  other: "Outras doações",
  disability: "Deficiência",
  type: "Tipo de sócio",
  enrolledAt: "Início do vínculo",
  leftAt: "Fim do vínculo",
  monthlyFee: "Mensalidade",
  minimumWage: "Salário mínimo",
  duesRateBps: "% da ACI",
  openingBalance: "Saldo inicial",
  feeModel: "Contribuição",
  title: "Nome",
  startDate: "Data",
  endDate: "Até",
  startTime: "Horário",
  meetings: "Encontros",
  location: "Local",
  emphasis: "Ênfase",
  partners: "Em conjunto com",
  recurring: "Recorrente",
  guestsCount: "Sem cadastro",
  attendees: "Participantes",
  purpose: "Finalidade",
  approvedAmount: "Valor aprovado",
  approvedOn: "Aprovada em",
  notes: "Observações",
  name: "Nome",
  kind: "Tipo de conta",
  role: "Cargo",
  year: "Ano",
  month: "Mês",
  status: "Situação",
  total: "Total",
  memberCount: "Sócios",
  perMember: "Valor por sócio",
  basis: "Base",
  goals: "Alvo estabelecido",
  closing: "Considerações finais",
  fileName: "Arquivo",
  coverages: "Períodos pagos",
  enabled: "Ativo",
  referenceDate: "Data de referência",
  rateBps: "% da ACI",
};

const money = new Set([
  "amount",
  "monthlyFee",
  "minimumWage",
  "openingBalance",
  "approvedAmount",
  "total",
  "perMember",
]);
const enums: Record<string, Record<string, string>> = {
  category: Object.fromEntries(Object.entries(entryCategories).map(([k, v]) => [k, v.label])),
  sex: sexLabels,
  maritalStatus: maritalStatusLabels,
  education: educationLabels,
  type: membershipTypeLabels,
  feeModel: feeModelLabels,
  role: roleLabels,
  direction: { in: "Entrada", out: "Saída" },
  kind: accountKindLabels,
  churchOfficer: churchOfficerLabels,
  registeredDonor: donorRegistryLabels,
  items: donationKindLabels,
  basis: duesBasisLabels,
  // ACI (confirmada/desfeita) e fichas (aguardando/aprovada/recusada).
  status: {
    confirmed: "confirmada",
    undone: "desfeita",
    pending: "aguardando",
    approved: "aprovada",
    rejected: "recusada",
  },
};

/** O valor de um campo como o Histórico mostra: dinheiro, data, rótulo da lista ou o nome do registro ligado (names, vindo da API). */
export function describeAuditValue(field: string, value: unknown, names: Record<string, string>): string {
  if (value === null || value === undefined || value === "") return "vazio";
  if (typeof value === "boolean") return value ? "sim" : "não";
  if (typeof value === "number") {
    if (money.has(field)) return formatBRL(value);
    if (field === "duesRateBps" || field === "rateBps") return `${formatPercent(value)}%`;
    return String(value);
  }
  if (Array.isArray(value)) {
    if (enums[field])
      return value.length ? value.map((v) => enums[field]![String(v)] ?? String(v)).join(", ") : "nenhuma";
    return `${value.length} ${value.length === 1 ? "item" : "itens"}`;
  }
  if (typeof value === "object") return "detalhes";
  const text = String(value);
  if (enums[field]?.[text]) return enums[field][text];
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return formatDate(text);
  if (/^\d{4}-\d{2}-\d{2}T/.test(text)) return new Date(text).toLocaleString("pt-BR");
  // Ligações a outros registros: o id não diz nada para quem lê, então mostra o nome (a API manda os nomes da página).
  if (/^[0-9a-f-]{36}$/.test(text)) return names[text] ?? "registro excluído";
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
}
