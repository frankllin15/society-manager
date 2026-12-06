import {
  accountKinds,
  attendanceRoles,
  churchOfficers,
  donationKinds,
  donorRegistries,
  duesBases,
  educationLevels,
  electionRules,
  entryCategoryKeys,
  entryOrigins,
  feeModels,
  mandateRoles,
  maritalStatuses,
  membershipTypes,
  sexes,
} from "@sm/shared";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "./auth-schema";

export * from "./auth-schema";

// Toda tabela de dados de uma sociedade tem organizationId: é a base do isolamento entre sociedades.
const id = () => uuid("id").primaryKey().defaultRandom();
const orgId = () =>
  uuid("organization_id")
    .notNull()
    .references(() => organizations.id);
const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const organizations = pgTable("organizations", {
  id: id(),
  name: text("name").notNull(),
  // Segredo do link público da ficha cadastral; null = ficha desativada.
  registrationToken: text("registration_token").unique(),
  ...timestamps,
});

export const feeModel = pgEnum("fee_model", feeModels);

// Parâmetros decididos em plenária a cada ano.
export const socialYears = pgTable(
  "social_years",
  {
    id: id(),
    organizationId: orgId(),
    year: integer("year").notNull(),
    feeModel: feeModel("fee_model").notNull().default("monthly"),
    monthlyFee: bigint("monthly_fee_cents", { mode: "number" }).notNull(),
    minimumWage: bigint("minimum_wage_cents", { mode: "number" }).notNull(),
    duesRateBps: integer("dues_rate_bps").notNull(),
    openingBalance: bigint("opening_balance_cents", { mode: "number" }).notNull().default(0),
    ...timestamps,
  },
  (t) => [unique().on(t.organizationId, t.year)],
);

// Pessoa pode ou não ser sócia: não sócios também participam de atividades.
export const sex = pgEnum("sex", sexes);
export const maritalStatus = pgEnum("marital_status", maritalStatuses);
export const educationLevel = pgEnum("education_level", educationLevels);
export const churchOfficer = pgEnum("church_officer", churchOfficers);
export const donorRegistry = pgEnum("donor_registry", donorRegistries);

export const people = pgTable(
  "people",
  {
    id: id(),
    organizationId: orgId(),
    fullName: text("full_name").notNull(),
    email: text("email"),
    phone: text("phone"),
    birthDate: date("birth_date"),
    sex: sex("sex"),
    maritalStatus: maritalStatus("marital_status"),
    education: educationLevel("education"),
    hasChildren: boolean("has_children"),
    childrenCount: smallint("children_count"),
    // Dado sensível (LGPD): só a diretoria vê.
    disability: text("disability"),
    address: text("address"),
    profession: text("profession"),
    // Dados eclesiásticos da ficha.
    church: text("church"),
    churchRole: text("church_role"),
    umpRole: text("ump_role"),
    churchOfficer: churchOfficer("church_officer"),
    registeredDonor: donorRegistry("registered_donor").array().notNull().default([]),
    // Conta de acesso da pessoa (gerada pela diretoria): é por aqui que a Área do sócio reconhece quem entrou.
    userId: text("user_id").references(() => authUsers.id),
    ...timestamps,
  },
  (t) => [index("people_org_name_idx").on(t.organizationId, t.fullName), unique().on(t.organizationId, t.userId)],
);

export const donationKind = pgEnum("donation_kind", donationKinds);

// Doações feitas pela pessoa em cada ano (estatística anual). Uma linha por pessoa e ano.
export const personDonations = pgTable(
  "person_donations",
  {
    id: id(),
    organizationId: orgId(),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id),
    year: integer("year").notNull(),
    items: donationKind("items").array().notNull().default([]),
    other: text("other"),
    ...timestamps,
  },
  (t) => [unique().on(t.personId, t.year)],
);

export const membershipType = pgEnum("membership_type", membershipTypes);

// Vínculo de sócio com período: permite saber quem era sócio em qualquer data.
export const memberships = pgTable(
  "memberships",
  {
    id: id(),
    organizationId: orgId(),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id),
    type: membershipType("type").notNull(),
    enrolledAt: date("enrolled_at").notNull(),
    // Exclusivo: no dia leftAt a pessoa já não tem este vínculo.
    leftAt: date("left_at"),
    ...timestamps,
  },
  (t) => [index("memberships_org_person_idx").on(t.organizationId, t.personId)],
);

export const accountKind = pgEnum("account_kind", accountKinds);

export const accounts = pgTable("accounts", {
  id: id(),
  organizationId: orgId(),
  name: text("name").notNull(),
  kind: accountKind("kind").notNull(),
  /** Conta desativada: sai das listas de lançamento, mas os lançamentos antigos continuam nela. */
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  ...timestamps,
});

export const entryDirection = pgEnum("entry_direction", ["in", "out"]);

export const entryCategory = pgEnum("entry_category", entryCategoryKeys);

export const entryOrigin = pgEnum("entry_origin", entryOrigins);

// Categoria própria da sociedade (ex.: "Lanche do Culto Jovem"): um nome sobre uma categoria fixa. A fixa decide
// entrada ou saída e o relatório da Federação; a própria só organiza o Caixa.
export const customCategories = pgTable(
  "custom_categories",
  {
    id: id(),
    organizationId: orgId(),
    name: text("name").notNull(),
    category: entryCategory("category").notNull(),
    ...timestamps,
  },
  (t) => [unique("custom_categories_org_name").on(t.organizationId, t.name)],
);

export const entries = pgTable(
  "entries",
  {
    id: id(),
    organizationId: orgId(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id),
    date: date("date").notNull(),
    // Derivada da categoria pela API; guardada para somar sem consultar a tabela de categorias.
    direction: entryDirection("direction").notNull(),
    category: entryCategory("category").notNull(),
    // Quem criou o lançamento e, por isso, onde ele pode ser alterado (ver entryPolicy).
    origin: entryOrigin("origin").notNull().default("manual"),
    amount: bigint("amount_cents", { mode: "number" }).notNull(),
    description: text("description").notNull(),
    personId: uuid("person_id").references(() => people.id),
    // Dinheiro de terceiros (ex.: doações repassadas ao LAE) não entra no resultado.
    thirdParty: boolean("third_party").notNull().default(false),
    // As duas pernas de uma transferência entre contas compartilham este id.
    transferId: uuid("transfer_id"),
    // Parte de um lançamento dividido: o id do original (que fica com a 1ª parte). Desfazer a ACI leva as partes junto.
    splitFrom: uuid("split_from"),
    activityId: uuid("activity_id").references(() => activities.id),
    grantId: uuid("grant_id").references(() => councilGrants.id),
    customCategoryId: uuid("custom_category_id").references(() => customCategories.id),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    ...timestamps,
  },
  // Listagem do caixa: sempre por sociedade e período.
  (t) => [index("entries_org_date_idx").on(t.organizationId, t.date)],
);

export const mandateRole = pgEnum("mandate_role", mandateRoles);

// Mandato: cargo de uma pessoa na diretoria de uma sociedade, válido para um ano. O cargo existe mesmo sem
// login (personId); quem tem login (userId) administra a sociedade. Gerar o acesso preenche o userId.
export const mandates = pgTable(
  "mandates",
  {
    id: id(),
    organizationId: orgId(),
    userId: text("user_id").references(() => authUsers.id),
    personId: uuid("person_id").references(() => people.id),
    role: mandateRole("role").notNull(),
    year: integer("year").notNull(),
  },
  (t) => [
    unique().on(t.organizationId, t.userId, t.year),
    unique().on(t.organizationId, t.personId, t.year),
    check("mandates_holder", sql`${t.userId} is not null or ${t.personId} is not null`),
  ],
);

export const auditAction = pgEnum("audit_action", ["create", "update", "delete"]);

// Histórico de alterações: quem mudou o quê, de qual valor para qual. Nunca é editado nem apagado.
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    organizationId: orgId(),
    userId: text("user_id")
      .notNull()
      .references(() => authUsers.id),
    entity: text("entity").notNull(),
    entityId: text("entity_id").notNull(),
    action: auditAction("action").notNull(),
    before: jsonb("before"),
    after: jsonb("after"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("audit_logs_org_entity_idx").on(t.organizationId, t.entity, t.entityId),
    // Tela de histórico: mais recentes primeiro.
    index("audit_logs_org_created_idx").on(t.organizationId, t.createdAt),
  ],
);

// Meses cobertos por um pagamento de mensalidade. Um PIX pode cobrir vários meses e várias pessoas (ex.: casal).
export const feeCoverages = pgTable(
  "fee_coverages",
  {
    id: id(),
    organizationId: orgId(),
    entryId: uuid("entry_id")
      .notNull()
      .references(() => entries.id),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id),
    year: integer("year").notNull(),
    month: smallint("month").notNull(),
  },
  (t) => [
    // Um mês de uma pessoa só pode ser pago uma vez.
    unique().on(t.personId, t.year, t.month),
    index("fee_coverages_org_year_idx").on(t.organizationId, t.year),
    index("fee_coverages_entry_idx").on(t.entryId),
  ],
);

export const attachmentProvider = pgEnum("attachment_provider", ["local", "drive", "link"]);

// Comprovantes de um lançamento. "link" guarda só o endereço (ex.: comprovantes antigos já no Drive).
export const attachments = pgTable(
  "attachments",
  {
    id: id(),
    organizationId: orgId(),
    entryId: uuid("entry_id")
      .notNull()
      .references(() => entries.id),
    provider: attachmentProvider("provider").notNull(),
    ref: text("ref").notNull(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type"),
    size: integer("size"),
    createdBy: text("created_by")
      .notNull()
      .references(() => authUsers.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("attachments_entry_idx").on(t.entryId)],
);

// Google Drive ligado à sociedade. Sem linha, os comprovantes vão para o disco da instância.
// O token fica ligado mesmo com uploadToDrive = false: os comprovantes já enviados ao Drive continuam abrindo.
export const driveConnections = pgTable("drive_connections", {
  organizationId: uuid("organization_id")
    .primaryKey()
    .references(() => organizations.id),
  // Refresh token cifrado (AES-256-GCM) com a chave derivada de BETTER_AUTH_SECRET.
  refreshToken: text("refresh_token").notNull(),
  folderId: text("folder_id").notNull(),
  accountEmail: text("account_email"),
  uploadToDrive: boolean("upload_to_drive").notNull().default(true),
  connectedBy: text("connected_by")
    .notNull()
    .references(() => authUsers.id),
  ...timestamps,
});

export const registrationStatus = pgEnum("registration_status", ["pending", "approved", "rejected"]);

// Fichas enviadas pelo link público. Só viram pessoa depois que a diretoria aprova.
export const registrationRequests = pgTable(
  "registration_requests",
  {
    id: id(),
    organizationId: orgId(),
    payload: jsonb("payload").notNull(),
    status: registrationStatus("status").notNull().default("pending"),
    personId: uuid("person_id").references(() => people.id),
    reviewedBy: text("reviewed_by").references(() => authUsers.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("registration_requests_org_status_idx").on(t.organizationId, t.status)],
);

// Mês fechado no caixa: lançamentos com data nesse mês não podem ser criados, alterados nem excluídos.
export const monthClosings = pgTable(
  "month_closings",
  {
    id: id(),
    organizationId: orgId(),
    year: integer("year").notNull(),
    month: smallint("month").notNull(),
    closedBy: text("closed_by")
      .notNull()
      .references(() => authUsers.id),
    closedAt: timestamp("closed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique().on(t.organizationId, t.year, t.month)],
);

export const duesBasis = pgEnum("dues_basis", duesBases);
export const aciStatus = pgEnum("aci_status", ["confirmed", "undone"]);

// Pagamento da ACI à Federação: guarda os números usados no cálculo, que não mudam se o rol mudar depois.
export const aciPayments = pgTable(
  "aci_payments",
  {
    id: id(),
    organizationId: orgId(),
    year: integer("year").notNull(),
    basis: duesBasis("basis").notNull(),
    referenceDate: date("reference_date").notNull(),
    memberCount: integer("member_count").notNull(),
    minimumWage: bigint("minimum_wage_cents", { mode: "number" }).notNull(),
    rateBps: integer("rate_bps").notNull(),
    perMember: bigint("per_member_cents", { mode: "number" }).notNull(),
    total: bigint("total_cents", { mode: "number" }).notNull(),
    entryId: uuid("entry_id")
      .notNull()
      .references(() => entries.id),
    status: aciStatus("status").notNull().default("confirmed"),
    createdBy: text("created_by")
      .notNull()
      .references(() => authUsers.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    undoneBy: text("undone_by").references(() => authUsers.id),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
  },
  // Uma ACI confirmada por ano; desfeita, pode ser confirmada de novo.
  (t) => [uniqueIndex("aci_payments_one_confirmed_idx").on(t.organizationId, t.year).where(sql`status = 'confirmed'`)],
);

// Atividade (programação) da sociedade, planejada ou realizada.
export const activities = pgTable(
  "activities",
  {
    id: id(),
    organizationId: orgId(),
    title: text("title").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date"),
    // Horário de início (HH:MM), quando há.
    startTime: text("start_time"),
    location: text("location"),
    emphasis: text("emphasis"),
    partners: text("partners"),
    description: text("description"),
    recurring: boolean("recurring").notNull().default(false),
    // Participantes sem cadastro (ex.: visitantes que não quiseram se cadastrar).
    guestsCount: integer("guests_count").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("activities_org_date_idx").on(t.organizationId, t.startDate)],
);

// Encontros da atividade recorrente: quantos estavam presentes em cada dia (a contagem que a secretaria faz).
export const activityMeetings = pgTable(
  "activity_meetings",
  {
    id: id(),
    organizationId: orgId(),
    activityId: uuid("activity_id")
      .notNull()
      .references(() => activities.id),
    date: date("date").notNull(),
    attendees: integer("attendees").notNull(),
  },
  (t) => [unique().on(t.activityId, t.date)],
);

export const attendanceRole = pgEnum("attendance_role", attendanceRoles);

export const activityAttendance = pgTable(
  "activity_attendance",
  {
    id: id(),
    organizationId: orgId(),
    activityId: uuid("activity_id")
      .notNull()
      .references(() => activities.id),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id),
    role: attendanceRole("role").notNull().default("participant"),
  },
  (t) => [unique().on(t.activityId, t.personId)],
);

// Partes de texto livre do relatório anual (o resto é calculado a partir dos dados).
export const annualReportTexts = pgTable(
  "annual_report_texts",
  {
    id: id(),
    organizationId: orgId(),
    year: integer("year").notNull(),
    goals: text("goals"),
    closing: text("closing"),
    ...timestamps,
  },
  (t) => [unique().on(t.organizationId, t.year)],
);

// Verba aprovada pelo Conselho; a execução sai dos lançamentos ligados (grant_id).
export const councilGrants = pgTable(
  "council_grants",
  {
    id: id(),
    organizationId: orgId(),
    year: integer("year").notNull(),
    purpose: text("purpose").notNull(),
    approvedAmount: bigint("approved_amount_cents", { mode: "number" }).notNull(),
    approvedOn: date("approved_on"),
    notes: text("notes"),
    ...timestamps,
  },
  (t) => [index("council_grants_org_year_idx").on(t.organizationId, t.year)],
);

// ---------- Votação (módulo portado do SisVoto) ----------
// As tabelas internas de uma eleição usam cascata: excluir a eleição ou "refazer o cargo" apaga as etapas dependentes.
export const electionRule = pgEnum("election_rule", electionRules);
export const nominationStatus = pgEnum("nomination_status", ["open", "closed"]);
export const candidacyStatus = pgEnum("candidacy_status", ["pending", "accepted", "declined"]);
export const electionEventKind = pgEnum("election_event_kind", ["voting", "registry", "check_in"]);

export const elections = pgTable(
  "elections",
  {
    id: id(),
    organizationId: orgId(),
    name: text("name").notNull(),
    // Quem é sócio ativo nesta data entra na lista de eleitores.
    referenceDate: date("reference_date").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("elections_org_idx").on(t.organizationId)],
);

export const electionVoters = pgTable(
  "election_voters",
  {
    id: id(),
    organizationId: orgId(),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    // Pessoa excluída do cadastro: o eleitor continua na eleição com o nome guardado.
    personId: uuid("person_id").references(() => people.id, { onDelete: "set null" }),
    // Foto do nome na inclusão: a ata de uma eleição antiga não muda se a pessoa for renomeada.
    name: text("name").notNull(),
    // Único no banco todo: a tela de votação não sabe a sociedade nem a eleição.
    code: text("code").notNull().unique(),
    canBeElected: boolean("can_be_elected").notNull().default(true),
    present: boolean("present").notNull().default(false),
  },
  (t) => [index("election_voters_election_idx").on(t.electionId), unique().on(t.electionId, t.personId)],
);

export const electionOffices = pgTable(
  "election_offices",
  {
    id: id(),
    organizationId: orgId(),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    position: integer("position").notNull(),
    rule: electionRule("rule").notNull().default("absolute"),
    // 0 = sem etapa de indicação: todos os elegíveis concorrem.
    maxNominations: integer("max_nominations").notNull().default(3),
    // null = indicação não iniciada.
    nominationStatus: nominationStatus("nomination_status"),
    electedVoterId: uuid("elected_voter_id").references(() => electionVoters.id),
    electedAt: timestamp("elected_at", { withTimezone: true }),
    // Critério registrado quando a Mesa decide (empate ou sem maioria no último escrutínio).
    electedNote: text("elected_note"),
    // Cargo da diretoria em que o eleito é lançado.
    mandateRole: mandateRole("mandate_role"),
  },
  (t) => [
    index("election_offices_election_idx").on(t.electionId),
    unique().on(t.electionId, t.mandateRole),
    unique().on(t.electionId, t.electedVoterId),
    // Uma indicação aberta por vez em cada eleição.
    uniqueIndex("election_offices_one_open_nomination_idx").on(t.electionId).where(sql`nomination_status = 'open'`),
  ],
);

export const electionNominations = pgTable(
  "election_nominations",
  {
    officeId: uuid("office_id")
      .notNull()
      .references(() => electionOffices.id, { onDelete: "cascade" }),
    nominatorId: uuid("nominator_id")
      .notNull()
      .references(() => electionVoters.id, { onDelete: "cascade" }),
    nomineeId: uuid("nominee_id")
      .notNull()
      .references(() => electionVoters.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.officeId, t.nominatorId, t.nomineeId] })],
);

// Só "accepted" entra na cédula.
export const electionCandidacies = pgTable(
  "election_candidacies",
  {
    officeId: uuid("office_id")
      .notNull()
      .references(() => electionOffices.id, { onDelete: "cascade" }),
    voterId: uuid("voter_id")
      .notNull()
      .references(() => electionVoters.id, { onDelete: "cascade" }),
    status: candidacyStatus("status").notNull().default("pending"),
  },
  (t) => [primaryKey({ columns: [t.officeId, t.voterId] })],
);

export const electionRounds = pgTable(
  "election_rounds",
  {
    id: id(),
    organizationId: orgId(),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    officeId: uuid("office_id")
      .notNull()
      .references(() => electionOffices.id, { onDelete: "cascade" }),
    number: smallint("number").notNull(),
    open: boolean("open").notNull().default(true),
  },
  (t) => [
    unique().on(t.officeId, t.number),
    // Um escrutínio aberto por vez em cada eleição.
    uniqueIndex("election_rounds_one_open_idx").on(t.electionId).where(sql`open`),
  ],
);

export const electionRoundCandidates = pgTable(
  "election_round_candidates",
  {
    roundId: uuid("round_id")
      .notNull()
      .references(() => electionRounds.id, { onDelete: "cascade" }),
    voterId: uuid("voter_id")
      .notNull()
      .references(() => electionVoters.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.roundId, t.voterId] })],
);

// Voto e comparecimento ficam separados: o voto não tem data nem eleitor.
export const electionVotes = pgTable(
  "election_votes",
  {
    id: id(),
    roundId: uuid("round_id")
      .notNull()
      .references(() => electionRounds.id, { onDelete: "cascade" }),
    // null = branco.
    candidateVoterId: uuid("candidate_voter_id").references(() => electionVoters.id),
  },
  (t) => [index("election_votes_round_idx").on(t.roundId)],
);

// A chave impede voto duplo, mesmo com cliques simultâneos.
export const electionAttendance = pgTable(
  "election_attendance",
  {
    roundId: uuid("round_id")
      .notNull()
      .references(() => electionRounds.id, { onDelete: "cascade" }),
    voterId: uuid("voter_id")
      .notNull()
      .references(() => electionVoters.id, { onDelete: "cascade" }),
    votedAt: timestamp("voted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.roundId, t.voterId] })],
);

// Registro das ações da eleição em texto (vira a tela de registro e o anexo do relatório). Nunca guarda em quem cada um votou.
export const electionEvents = pgTable(
  "election_events",
  {
    id: id(),
    organizationId: orgId(),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    kind: electionEventKind("kind").notNull(),
    text: text("text").notNull(),
    // null = o próprio eleitor (credenciamento pelo código).
    userId: text("user_id").references(() => authUsers.id),
  },
  (t) => [index("election_events_election_idx").on(t.electionId, t.at)],
);
