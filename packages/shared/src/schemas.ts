import { z } from "zod";

// Schemas compartilhados: validam o formulário no front e a requisição na API.

export const mandateRoles = ["president", "vice_president", "first_secretary", "second_secretary", "treasurer"] as const;
export type MandateRole = (typeof mandateRoles)[number];

export const roleLabels: Record<MandateRole, string> = {
  president: "Presidente",
  vice_president: "Vice-presidente",
  first_secretary: "1º Secretário",
  second_secretary: "2º Secretário",
  treasurer: "Tesoureiro",
};

const cents = z.number().int("Valor em centavos deve ser inteiro");

/** Como os sócios ativos contribuem no ano (decidido em plenária). */
export const feeModels = ["monthly", "annual", "none"] as const;
export type FeeModel = (typeof feeModels)[number];
export const feeModelLabels: Record<FeeModel, string> = {
  monthly: "Mensalidade",
  annual: "Anuidade (% do salário mínimo)",
  none: "Sem cobrança",
};

export const socialYearSchema = z.object({
  feeModel: z.enum(feeModels).default("monthly"),
  monthlyFee: cents.min(0, "A mensalidade não pode ser negativa"),
  minimumWage: cents.positive("Informe o salário mínimo do ano"),
  duesRateBps: z.number().int().min(0).max(10_000, "O percentual deve ficar entre 0% e 100%"),
  openingBalance: cents,
});
export type SocialYearInput = z.infer<typeof socialYearSchema>;

export const accountKinds = ["bank", "cash"] as const;
export const accountKindLabels: Record<(typeof accountKinds)[number], string> = {
  bank: "Conta bancária",
  cash: "Dinheiro em espécie",
};

export const accountSchema = z.object({
  name: z.string().trim().min(1, "Dê um nome para a conta").max(80),
  kind: z.enum(accountKinds),
});
export type AccountInput = z.infer<typeof accountSchema>;

// Opções iguais às colunas da estatística do rol, para o relatório sair sem conversão.
export const sexes = ["female", "male"] as const;
export const sexLabels: Record<(typeof sexes)[number], string> = { female: "Feminino", male: "Masculino" };

export const maritalStatuses = ["single", "married", "divorced", "widowed"] as const;
export const maritalStatusLabels: Record<(typeof maritalStatuses)[number], string> = {
  single: "Solteiro(a)",
  married: "Casado(a)",
  divorced: "Divorciado(a)",
  widowed: "Viúvo(a)",
};

// Escolaridade como a pessoa informa, na ordem em que aparece no formulário.
export const educationLevels = [
  "elementary_incomplete",
  "elementary",
  "high_school_incomplete",
  "high_school",
  "technical",
  "undergraduate_incomplete",
  "undergraduate",
  "postgraduate",
  "masters",
  "doctorate",
  "postdoc",
] as const;
export type EducationLevel = (typeof educationLevels)[number];
export const educationLabels: Record<EducationLevel, string> = {
  elementary_incomplete: "Fundamental incompleto",
  elementary: "Fundamental completo",
  high_school_incomplete: "Médio incompleto",
  high_school: "Médio completo",
  technical: "Técnico",
  undergraduate_incomplete: "Superior incompleto (cursando)",
  undergraduate: "Superior completo",
  postgraduate: "Pós-graduação (especialização)",
  masters: "Mestrado",
  doctorate: "Doutorado",
  postdoc: "Pós-doutorado",
};

// Faixas da estatística anual da Federação. Conta o nível concluído: "Médio incompleto" entra em Fundamental,
// "Superior incompleto" em Médio; Mestrado, Doutorado e Pós-doutorado entram em Pós-graduação.
export const educationBands = ["elementary", "high_school", "technical", "undergraduate", "postgraduate"] as const;
export type EducationBand = (typeof educationBands)[number];
export const educationBandLabels: Record<EducationBand, string> = {
  elementary: "Fundamental",
  high_school: "Médio",
  technical: "Técnico",
  undergraduate: "Graduação",
  postgraduate: "Pós-graduação",
};
export const educationBand: Record<EducationLevel, EducationBand> = {
  elementary_incomplete: "elementary",
  elementary: "elementary",
  high_school_incomplete: "elementary",
  high_school: "high_school",
  technical: "technical",
  undergraduate_incomplete: "high_school",
  undergraduate: "undergraduate",
  postgraduate: "postgraduate",
  masters: "postgraduate",
  doctorate: "postgraduate",
  postdoc: "postgraduate",
};

// Oficiais da igreja (IPB): presbíteros e diáconos.
export const churchOfficers = ["elder", "deacon"] as const;
export const churchOfficerLabels: Record<(typeof churchOfficers)[number], string> = { elder: "Presbítero", deacon: "Diácono" };

/** "Cadastrado como doador" da ficha: fica no cadastro, não muda a cada ano. */
export const donorRegistries = ["blood", "marrow", "organs"] as const;
export type DonorRegistry = (typeof donorRegistries)[number];
export const donorRegistryLabels: Record<(typeof donorRegistries)[number], string> = { blood: "Sangue", marrow: "Medula", organs: "Órgãos" };

/** Doações feitas no ano (seção "Doações" da ficha da estatística anual). */
export const donationKinds = ["blood", "marrow", "platelets", "clothes", "food", "hygiene", "literature", "hair", "money"] as const;
export type DonationKind = (typeof donationKinds)[number];
export const donationKindLabels: Record<(typeof donationKinds)[number], string> = {
  blood: "Sangue",
  marrow: "Medula",
  platelets: "Plaqueta",
  clothes: "Roupa",
  food: "Alimentos",
  hygiene: "Higiene pessoal",
  literature: "Literatura",
  hair: "Cabelo",
  money: "Ofertas em dinheiro",
};

export const membershipTypes = ["active", "cooperating"] as const;
export type MembershipType = (typeof membershipTypes)[number];
export const membershipTypeLabels: Record<MembershipType, string> = {
  active: "Sócio ativo",
  cooperating: "Sócio cooperador",
};

const isoDate = z.iso.date("Data inválida");
const optionalText = (max: number) =>
  z.string().trim().max(max).transform((v) => v || null).nullable().optional();

export const personSchema = z.object({
  fullName: z.string().trim().min(3, "Informe o nome completo").max(120),
  email: z.email("E-mail inválido").nullable().optional().or(z.literal("").transform(() => null)),
  phone: optionalText(30),
  birthDate: isoDate.nullable().optional(),
  sex: z.enum(sexes).nullable().optional(),
  maritalStatus: z.enum(maritalStatuses).nullable().optional(),
  education: z.enum(educationLevels).nullable().optional(),
  hasChildren: z.boolean().nullable().optional(),
  childrenCount: z.number().int().min(0, "Quantidade de filhos inválida").max(30, "Quantidade de filhos inválida").nullable().optional(),
  /** Dado sensível (LGPD): visível só para a diretoria. */
  disability: optionalText(200),
  address: optionalText(300),
  profession: optionalText(120),
  church: optionalText(120),
  churchRole: optionalText(120),
  umpRole: optionalText(120),
  churchOfficer: z.enum(churchOfficers).nullable().optional(),
  registeredDonor: z.array(z.enum(donorRegistries)).max(donorRegistries.length).optional(),
});
export type PersonInput = z.infer<typeof personSchema>;

export const personDonationSchema = z.object({
  items: z.array(z.enum(donationKinds)).max(donationKinds.length),
  other: optionalText(200),
});
export type PersonDonationInput = z.infer<typeof personDonationSchema>;

/** Arrolar ou mudar o tipo de sócio a partir de uma data. */
export const membershipChangeSchema = z.object({ type: z.enum(membershipTypes), date: isoDate });
/** Desarrolar a partir de uma data. */
export const membershipLeaveSchema = z.object({ date: isoDate });

/** Origem do lançamento: onde ele foi criado e, por isso, onde pode ser alterado. */
export const entryOrigins = ["manual", "transfer", "monthly_fee", "aci"] as const;
export type EntryOrigin = (typeof entryOrigins)[number];

// Categorias fixas do caixa. A categoria define se é entrada ou saída.
export const entryCategories = {
  monthly_fee: { direction: "in", label: "Mensalidade / anuidade" },
  registration: { direction: "in", label: "Inscrição de evento" },
  donation: { direction: "in", label: "Doação / oferta" },
  council_grant: { direction: "in", label: "Verba do Conselho" },
  sale: { direction: "in", label: "Venda (camisas, etc.)" },
  interest: { direction: "in", label: "Rendimento da conta" },
  other_in: { direction: "in", label: "Outra entrada" },
  event_expense: { direction: "out", label: "Despesa de evento" },
  purchase: { direction: "out", label: "Compra" },
  reimbursement: { direction: "out", label: "Reembolso" },
  federation_dues: { direction: "out", label: "ACI (Federação)" },
  council_refund: { direction: "out", label: "Devolução ao Conselho" },
  third_party_payout: { direction: "out", label: "Repasse a terceiros" },
  other_out: { direction: "out", label: "Outra saída" },
  // Só pela rota de transferência, que cria as duas pernas juntas.
  transfer_out: { direction: "out", label: "Transferência (saída)" },
  transfer_in: { direction: "in", label: "Transferência (entrada)" },
} as const satisfies Record<string, { direction: "in" | "out"; label: string }>;

export type EntryCategory = keyof typeof entryCategories;
export const entryCategoryKeys = Object.keys(entryCategories) as [EntryCategory, ...EntryCategory[]];

export const entrySchema = z.object({
  date: isoDate,
  description: z.string().trim().min(1, "Descreva o lançamento").max(200),
  category: z.enum(entryCategoryKeys),
  amount: cents.positive("O valor precisa ser maior que zero"),
  accountId: z.uuid("Escolha a conta"),
  personId: z.uuid().nullable().optional(),
  /** Dinheiro que só passa pelo caixa (ex.: doações repassadas ao LAE): fica fora do resultado. */
  thirdParty: z.boolean().optional(),
  /** Atividade a que o lançamento pertence (ex.: compras do churrasco da plenária). */
  activityId: z.uuid().nullable().optional(),
  /** Verba do Conselho que este lançamento recebe, gasta ou devolve. */
  grantId: z.uuid().nullable().optional(),
});
export type EntryInput = z.infer<typeof entrySchema>;

/** Pagamento de mensalidade: um lançamento no caixa ligado aos meses e pessoas que ele cobre. */
export const feePaymentSchema = z.object({
  date: isoDate,
  accountId: z.uuid("Escolha a conta"),
  amount: cents.positive("O valor precisa ser maior que zero"),
  year: z.number().int().min(2000).max(2100),
  coverages: z
    .array(
      z.object({
        personId: z.uuid(),
        // Ano do período, quando o pagamento cobre outro ano (ex.: dezembro e janeiro no mesmo PIX); sem ele, vale o ano do pagamento.
        year: z.number().int().min(2000).max(2100).optional(),
        // 1 a 12 na mensalidade; 0 (ANNUAL_PERIOD) na anuidade.
        months: z.array(z.number().int().min(0).max(12)).min(1, "Marque pelo menos um mês"),
      }),
    )
    .min(1, "Escolha quem está pagando"),
  description: z.string().trim().max(200).optional(),
});
export type FeePaymentInput = z.infer<typeof feePaymentSchema>;

/** Inclusão de alguém na diretoria (qualquer membro da diretoria pode incluir). */
// Pela pessoa do cadastro que já tem acesso (personId) ou, como antes, pelo e-mail (entra pelo link no e-mail).
export const boardMemberSchema = z
  .object({
    personId: z.uuid().optional(),
    email: z.string().trim().toLowerCase().pipe(z.email("E-mail inválido")).optional(),
    role: z.enum(mandateRoles),
    year: z.number().int().min(2000).max(2100),
  })
  .refine((b) => !!b.personId !== !!b.email, { message: "Escolha a pessoa", path: ["personId"] });
export type BoardMemberInput = z.infer<typeof boardMemberSchema>;

/** Tipos de comprovante aceitos e tamanho máximo do arquivo. */
export const attachmentTypes = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"] as const;
export const attachmentMaxBytes = 10 * 1024 * 1024;

/** Comprovante que já está em outro lugar (ex.: link do Drive dos anos anteriores). */
export const attachmentLinkSchema = z.object({
  entryId: z.uuid(),
  url: z.url({ protocol: /^https$/, error: "Use um link https" }),
  fileName: z.string().trim().min(1, "Dê um nome ao comprovante").max(120),
});

/** Ficha cadastral preenchida pela própria pessoa no link público. */
/** Login: letras sem acento, números, ponto e sublinhado (regra do Better Auth), guardado em minúsculas. */
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_.]{3,30}$/, "O login deve ter de 3 a 30 letras (sem acento), números, ponto ou sublinhado. Ex.: ana.souza");

/** Criar uma sociedade pelo link de criação: a sociedade, a primeira pessoa da diretoria e a senha dela. */
export const orgSetupSchema = z.object({
  organizationName: z.string().trim().min(3, "Informe o nome da sociedade").max(120),
  fullName: z.string().trim().min(3, "Informe seu nome completo").max(120),
  username: usernameSchema,
  email: z.email("E-mail inválido").nullable().optional().or(z.literal("").transform(() => null)),
  password: z.string().min(8, "A senha precisa ter pelo menos 8 caracteres.").max(128),
});
export type OrgSetupInput = z.infer<typeof orgSetupSchema>;

export const registrationSchema = personSchema.extend({
  consent: z.literal(true, "É preciso concordar com o uso dos dados para enviar a ficha"),
  /** Campo invisível: pessoas não preenchem, robôs sim. */
  website: z.string().max(0).optional(),
});
export type RegistrationInput = z.infer<typeof registrationSchema>;

/** Aprovar uma ficha: sem personId cria pessoa nova; com personId atualiza o cadastro existente. */
export const registrationApproveSchema = z.object({ personId: z.uuid().optional() });

/** Transferência entre contas (ex.: depositar no banco o dinheiro em espécie). */
export const transferSchema = z
  .object({
    date: isoDate,
    fromAccountId: z.uuid("Escolha a conta de origem"),
    toAccountId: z.uuid("Escolha a conta de destino"),
    amount: cents.positive("O valor precisa ser maior que zero"),
    description: z.string().trim().max(200).optional(),
  })
  .refine((t) => t.fromAccountId !== t.toAccountId, { message: "As contas de origem e destino precisam ser diferentes", path: ["toAccountId"] });
export type TransferInput = z.infer<typeof transferSchema>;

export const attendanceRoles = ["participant", "speaker", "organizer"] as const;
export type AttendanceRole = (typeof attendanceRoles)[number];
export const attendanceRoleLabels: Record<AttendanceRole, string> = {
  participant: "Participante",
  speaker: "Ministrou / conduziu",
  organizer: "Organizou",
};

const optionalLongText = (max: number) =>
  z.string().trim().max(max).transform((v) => v || null).nullable().optional();

/** Atividade da sociedade: o que foi planejado e, depois, o que aconteceu. */
export const activitySchema = z
  .object({
    title: z.string().trim().min(3, "Dê um nome para a atividade").max(120),
    startDate: isoDate,
    endDate: isoDate.nullable().optional(),
    location: optionalLongText(120),
    emphasis: optionalLongText(120),
    partners: optionalLongText(200),
    description: optionalLongText(5_000),
    recurring: z.boolean().optional(),
  })
  .refine((a) => !a.endDate || a.endDate >= a.startDate, { message: "A data de término não pode ser antes do início", path: ["endDate"] });
export type ActivityInput = z.infer<typeof activitySchema>;

/** Presença: substitui a lista inteira de uma vez. */
export const attendanceSchema = z.object({
  attendees: z.array(z.object({ personId: z.uuid(), role: z.enum(attendanceRoles) })).max(500),
  guestsCount: z.number().int().min(0, "Não pode ser negativo").max(10_000),
});
export type AttendanceInput = z.infer<typeof attendanceSchema>;

/** Textos livres do relatório anual. */
export const reportTextsSchema = z.object({
  goals: optionalLongText(20_000),
  closing: optionalLongText(20_000),
});

/** Verba do Conselho: valor aprovado para uma finalidade; os lançamentos ligados mostram a execução. */
export const grantSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  purpose: z.string().trim().min(3, "Descreva a finalidade da verba").max(200),
  approvedAmount: cents.positive("Informe o valor aprovado"),
  approvedOn: isoDate.nullable().optional(),
  notes: optionalLongText(2_000),
});
export type GrantInput = z.infer<typeof grantSchema>;

/** Dividir um lançamento em partes (ex.: parte paga com a verba, parte com as inscrições). */
export const splitSchema = z.object({
  parts: z
    .array(z.object({ amount: cents.positive("Cada parte precisa ter valor maior que zero"), grantId: z.uuid().nullable().optional() }))
    .min(2, "Divida em pelo menos duas partes")
    .max(10),
});
export type SplitInput = z.infer<typeof splitSchema>;

// ---------- Votação ----------
const electionName = z.string().trim().min(1, "Informe o nome").max(120, "Até 120 caracteres");
export const electionCreateSchema = z.object({ name: electionName, referenceDate: isoDate, copyFrom: z.uuid().nullable().optional() });
export const electionUpdateSchema = z.object({ name: electionName.optional(), referenceDate: isoDate.optional() });
export const electionOfficeSchema = z.object({
  name: electionName,
  position: z.number().int().min(1).max(99).optional(),
  rule: z.enum(["absolute", "simple"]),
  maxNominations: z.number().int("Número inválido").min(0, "Mínimo 0").max(50, "Máximo 50"),
  mandateRole: z.enum(mandateRoles).nullable().optional(),
});
export const electionVoterUpdateSchema = z.object({ present: z.boolean().optional(), canBeElected: z.boolean().optional() });
