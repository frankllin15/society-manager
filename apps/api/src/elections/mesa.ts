import { schema } from "@sm/db";
import {
  boardStatus,
  type Command,
  type ElectionCreateInput,
  type ElectionOfficeInput,
  type ElectionUpdateInput,
  type ElectionVoterUpdateInput,
  electedRoles,
  electProblem,
  formatDate,
  includeProblem,
  type mandateRoles,
  plural,
  roleLabels,
} from "@sm/shared";
import { and, asc, count, desc, eq, inArray, isNotNull, max, sql } from "drizzle-orm";
import { addMandate, allowedYear } from "../board/board";
import { feeOverview } from "../fees/fees";
import { roll } from "../people/roll";
import { db, type Tx } from "../platform/db";
import { type Actor, lockOrganization, type OrgWrite, orgWrite } from "../platform/org-write";
import { notice, refuse } from "../platform/refusal";
import {
  electionState,
  isUniqueViolation,
  type LiveKind,
  lockElection,
  logEvent,
  newVoterCodes,
  notifyElection,
  roundResult,
} from "./elections";

// O que a Mesa faz numa Eleição: cria, ajusta eleitores e Cargos, conduz as Etapas e lança os eleitos na Diretoria.
// Cada passo do Cargo é conferido no officeWorkflow (@sm/shared), que também diz o que gravar.
// O que a Mesa faz fica no registro da Eleição (logEvent), não no Histórico; criar e excluir a Eleição entram no Histórico.

type Election = typeof schema.elections.$inferSelect;
type Q = Tx | typeof db;

// ---------- Peças comuns ----------

// Retrato da eleição já travada e o Cargo pedido, com o fluxo dele.
async function officeFlow(tx: Tx, e: { id: string; organizationId: string }, officeId: string) {
  const s = (await electionState(e.id, e.organizationId, tx))!;
  const o = s.offices.find((x) => x.id === officeId);
  if (!o) throw notice("Cargo inexistente", 404);
  return { s, o };
}

function must<T>(c: Command<T>) {
  if (!c.ok) throw notice(c.message);
  return c;
}

async function voterOf(tx: Tx, electionId: string, voterId: string) {
  const [v] = await tx
    .select()
    .from(schema.electionVoters)
    .where(and(eq(schema.electionVoters.id, voterId), eq(schema.electionVoters.electionId, electionId)));
  if (!v) throw notice("Eleitor inexistente", 404);
  return v;
}

async function electionOf(q: Q, orgId: string, id: string) {
  const [e] = await q
    .select()
    .from(schema.elections)
    .where(and(eq(schema.elections.id, id), eq(schema.elections.organizationId, orgId)));
  if (!e) throw refuse("not_found", 404);
  return e;
}

// Depois que algum Cargo começou, a lista de eleitores e a data de referência ficam fixas.
const anyOfficeStarted = async (tx: Tx, e: { id: string; organizationId: string }) =>
  (await electionState(e.id, e.organizationId, tx))!.offices.some((o) => o.started);

// Quem já votou, concorreu, indicou, foi indicado ou foi eleito não pode ser removido: mudaria o histórico.
async function participants(q: Q, electionId: string) {
  const roundOf = eq(schema.electionRounds.electionId, electionId);
  const officeOf = eq(schema.electionOffices.electionId, electionId);
  const [att, cands, noms, elected] = await Promise.all([
    q
      .select({ v: schema.electionAttendance.voterId })
      .from(schema.electionAttendance)
      .innerJoin(schema.electionRounds, eq(schema.electionRounds.id, schema.electionAttendance.roundId))
      .where(roundOf),
    q
      .select({ v: schema.electionRoundCandidates.voterId })
      .from(schema.electionRoundCandidates)
      .innerJoin(schema.electionRounds, eq(schema.electionRounds.id, schema.electionRoundCandidates.roundId))
      .where(roundOf),
    q
      .select({ a: schema.electionNominations.nominatorId, b: schema.electionNominations.nomineeId })
      .from(schema.electionNominations)
      .innerJoin(schema.electionOffices, eq(schema.electionOffices.id, schema.electionNominations.officeId))
      .where(officeOf),
    q
      .select({ v: schema.electionOffices.electedVoterId })
      .from(schema.electionOffices)
      .where(and(officeOf, isNotNull(schema.electionOffices.electedVoterId))),
  ]);
  return new Set([
    ...att.map((r) => r.v),
    ...cands.map((r) => r.v),
    ...noms.flatMap((r) => [r.a, r.b]),
    ...elected.map((r) => r.v!),
  ]);
}

// Inclui os sócios ativos na data que ainda não estão na lista. Ninguém é removido: quem deixou de ser ativo só é apontado.
async function syncVoters(tx: Tx, e: Election, userId: string) {
  const active = (await roll(e.organizationId, tx)).activeOn(e.referenceDate);
  const voters = await tx.select().from(schema.electionVoters).where(eq(schema.electionVoters.electionId, e.id));
  const listed = new Set(voters.map((v) => v.personId));
  const toAdd = active.size
    ? (
        await tx
          .select({ id: schema.people.id, name: schema.people.fullName })
          .from(schema.people)
          .where(inArray(schema.people.id, [...active]))
      ).filter((p) => !listed.has(p.id))
    : [];
  if (toAdd.length) {
    const codes = await newVoterCodes(tx, toAdd.length);
    await tx.insert(schema.electionVoters).values(
      toAdd.map((p, i) => ({
        organizationId: e.organizationId,
        electionId: e.id,
        personId: p.id,
        name: p.name,
        code: codes[i]!,
      })),
    );
    await logEvent(
      tx,
      e,
      "registry",
      `Atualizou a lista pelo cadastro: ${plural(toAdd.length, "eleitor incluído", "eleitores incluídos")}`,
      userId,
    );
  }
  const notActive = voters.filter((v) => v.personId && !active.has(v.personId)).map((v) => v.name);
  return { added: toAdd.length, notActive };
}

const presentCount = async (tx: Tx, electionId: string) =>
  (
    await tx
      .select({ n: count() })
      .from(schema.electionVoters)
      .where(and(eq(schema.electionVoters.electionId, electionId), eq(schema.electionVoters.present, true)))
  )[0]!.n;

// Transação com a eleição travada para a mesa.
// Toda escrita da mesa avisa as telas abertas (o aviso só sai se a transação for confirmada).
type ElectionWrite<T> = (w: OrgWrite, e: Election) => Promise<T>;
const writeElection = <T>(kind: LiveKind, actor: Actor, electionId: string, fn: ElectionWrite<T>) =>
  orgWrite(actor, async (w) => {
    const e = await lockElection(w.tx, electionId, "update", w.orgId);
    const result = await fn(w, e);
    await notifyElection(w.tx, e.id, kind);
    return result;
  });
// Muda o que o celular mostra (etapa, presença, elegíveis, nomes): avisa todas as telas.
const withElection = <T>(actor: Actor, electionId: string, fn: ElectionWrite<T>) =>
  writeElection("stage", actor, electionId, fn);
// Só a mesa e o telão veem (aceites, cargos novos, lista antes de começar, Diretoria): os celulares não são acordados.
const withElectionBoardOnly = <T>(actor: Actor, electionId: string, fn: ElectionWrite<T>) =>
  writeElection("progress", actor, electionId, fn);

const ruleLabel = (r: string) => (r === "simple" ? "simples" : "absoluta");

// ---------- Eleições ----------

/** As eleições da Sociedade, da mais nova para a mais antiga, com a fase e os números de cada uma. */
export async function listElections(orgId: string) {
  const elections = await db
    .select()
    .from(schema.elections)
    .where(eq(schema.elections.organizationId, orgId))
    .orderBy(desc(schema.elections.createdAt));
  const states = await Promise.all(elections.map((e) => electionState(e.id, orgId)));
  return elections.map((e, i) => {
    const s = states[i]!;
    return {
      ...e,
      phase: s.phase,
      offices: s.offices.length,
      filled: s.offices.filter((o) => o.elected).length,
      voters: s.quorum.total,
    };
  });
}

export async function electionDetail(orgId: string, id: string) {
  const state = await electionState(id, orgId);
  if (!state) throw refuse("not_found", 404);
  return state;
}

/** Cria com a foto dos sócios ativos na data e os cargos padrão (os da diretoria) ou os de outra eleição. */
export async function createElection(actor: Actor, { name, referenceDate, copyFrom }: ElectionCreateInput) {
  return orgWrite(actor, async ({ tx, orgId, userId, audit }) => {
    const [e] = await tx.insert(schema.elections).values({ organizationId: orgId, name, referenceDate }).returning();
    await audit({ entity: "election", entityId: e!.id, action: "create", after: e });
    let offices: {
      name: string;
      position: number;
      rule: "absolute" | "simple";
      maxNominations: number;
      mandateRole: (typeof mandateRoles)[number] | null;
    }[];
    if (copyFrom) {
      const [base] = await tx
        .select()
        .from(schema.elections)
        .where(and(eq(schema.elections.id, copyFrom), eq(schema.elections.organizationId, orgId)));
      if (!base) throw notice("Eleição de origem não encontrada", 404);
      offices = await tx
        .select({
          name: schema.electionOffices.name,
          position: schema.electionOffices.position,
          rule: schema.electionOffices.rule,
          maxNominations: schema.electionOffices.maxNominations,
          mandateRole: schema.electionOffices.mandateRole,
        })
        .from(schema.electionOffices)
        .where(eq(schema.electionOffices.electionId, base.id));
    } else {
      offices = electedRoles.map((role, i) => ({
        name: roleLabels[role],
        position: i + 1,
        rule: "absolute" as const,
        maxNominations: 3,
        mandateRole: role,
      }));
    }
    if (offices.length)
      await tx
        .insert(schema.electionOffices)
        .values(offices.map((o) => ({ ...o, organizationId: orgId, electionId: e!.id })));
    await logEvent(
      tx,
      e!,
      "registry",
      copyFrom ? "Criou a eleição copiando os cargos de outra eleição" : "Criou a eleição com os cargos da diretoria",
      userId,
    );
    await syncVoters(tx, e!, userId);
    return e!.id;
  });
}

export async function updateElection(actor: Actor, id: string, input: ElectionUpdateInput) {
  return withElection(actor, id, async ({ tx, userId }, e) => {
    if (input.name && input.name !== e.name) {
      await tx.update(schema.elections).set({ name: input.name }).where(eq(schema.elections.id, e.id));
      await logEvent(tx, e, "registry", `Renomeou a eleição de "${e.name}" para "${input.name}"`, userId);
    }
    if (input.referenceDate && input.referenceDate !== e.referenceDate) {
      if (await anyOfficeStarted(tx, e)) throw notice("A votação já começou: a data de referência não muda mais.");
      const [updated] = await tx
        .update(schema.elections)
        .set({ referenceDate: input.referenceDate })
        .where(eq(schema.elections.id, e.id))
        .returning();
      await logEvent(tx, e, "registry", `Mudou a data de referência para ${formatDate(input.referenceDate)}`, userId);
      return syncVoters(tx, updated!, userId);
    }
    return { added: 0, notActive: [] as string[] };
  });
}

/** Só antes de começar: depois, a eleição faz parte do histórico. */
export async function removeElection(actor: Actor, id: string) {
  // Avisa todas as telas: o celular de quem tinha código desta eleição precisa sair da tela de espera.
  await withElection(actor, id, async ({ tx, audit }, e) => {
    if (await anyOfficeStarted(tx, e))
      throw notice("A votação desta eleição já começou, por isso ela não pode ser excluída.");
    await tx.delete(schema.elections).where(eq(schema.elections.id, e.id));
    await audit({ entity: "election", entityId: e.id, action: "delete", before: e });
  });
}

export async function syncElectionVoters(actor: Actor, id: string) {
  return withElectionBoardOnly(actor, id, async ({ tx, userId }, e) => {
    if (await anyOfficeStarted(tx, e)) throw notice("A votação já começou: inclua novos eleitores um a um.");
    return syncVoters(tx, e, userId);
  });
}

/** A eleição existe nesta Sociedade (para abrir os avisos ao vivo). */
export async function electionId(orgId: string, id: string) {
  return (await electionOf(db, orgId, id)).id;
}

/** O registro da Eleição, do mais novo para o mais antigo. */
export async function electionEvents(orgId: string, id: string) {
  return db
    .select({
      id: schema.electionEvents.id,
      at: schema.electionEvents.at,
      kind: schema.electionEvents.kind,
      text: schema.electionEvents.text,
      by: sql<
        string | null
      >`coalesce(nullif(${schema.authUsers.name}, ''), ${schema.authUsers.displayUsername}, ${schema.authUsers.email})`,
    })
    .from(schema.electionEvents)
    .leftJoin(schema.authUsers, eq(schema.authUsers.id, schema.electionEvents.userId))
    .where(and(eq(schema.electionEvents.electionId, id), eq(schema.electionEvents.organizationId, orgId)))
    .orderBy(desc(schema.electionEvents.at), desc(schema.electionEvents.id));
}

// ---------- Eleitores ----------

/** Lista com código e situação, mais as pessoas do cadastro que podem ser incluídas. */
export async function electionVoters(orgId: string, id: string) {
  const e = await electionOf(db, orgId, id);
  const year = Number(e.referenceDate.slice(0, 4));
  const [voters, people, rol, part, fees] = await Promise.all([
    db
      .select()
      .from(schema.electionVoters)
      .where(eq(schema.electionVoters.electionId, e.id))
      .orderBy(asc(schema.electionVoters.name)),
    db
      .select({
        id: schema.people.id,
        fullName: schema.people.fullName,
        phone: schema.people.phone,
        birthDate: schema.people.birthDate,
      })
      .from(schema.people)
      .where(eq(schema.people.organizationId, orgId))
      .orderBy(asc(schema.people.fullName)),
    roll(orgId),
    participants(db, e.id),
    // Contribuição no ano até a data de referência: ajuda a Mesa quando o estatuto exige estar em dia.
    feeOverview(orgId, year, Number(e.referenceDate.slice(5, 7))),
  ]);
  const feesOf = new Map(fees.rows.map((r) => [r.personId, r.engagement]));
  const active = rol.activeOn(e.referenceDate);
  const listed = new Set(voters.map((v) => v.personId));
  const personOf = new Map(people.map((p) => [p.id, p]));
  return {
    voters: voters.map(({ organizationId: _o, electionId: _e, ...v }) => ({
      ...v,
      phone: v.personId ? (personOf.get(v.personId)?.phone ?? null) : null,
      // Ajuda a Mesa no desempate: idade e tempo de sócio.
      birthDate: v.personId ? (personOf.get(v.personId)?.birthDate ?? null) : null,
      memberSince: v.personId ? rol.firstEnrolled(v.personId) : null,
      activeOnDate: !!v.personId && active.has(v.personId),
      fees: v.personId ? (feesOf.get(v.personId) ?? null) : null,
      participated: part.has(v.id),
    })),
    others: people
      .filter((p) => !listed.has(p.id))
      .map((p) => ({ id: p.id, fullName: p.fullName, active: active.has(p.id) })),
  };
}

/** Inclusão manual, só de pessoas do cadastro. Quem não é sócio ativo na data entra com registro disso. */
export async function addVoter(actor: Actor, id: string, personId: string) {
  await withElection(actor, id, async ({ tx, orgId, userId }, e) => {
    const [person] = await tx
      .select()
      .from(schema.people)
      .where(and(eq(schema.people.id, personId), eq(schema.people.organizationId, orgId)));
    if (!person) throw notice("Pessoa não encontrada", 404);
    const [code] = await newVoterCodes(tx, 1);
    try {
      await tx
        .insert(schema.electionVoters)
        .values({ organizationId: orgId, electionId: e.id, personId, name: person.fullName, code: code! });
    } catch (err) {
      if (isUniqueViolation(err)) throw notice(`${person.fullName} já está na lista de eleitores`);
      throw err;
    }
    const active = (await roll(orgId, tx)).activeOn(e.referenceDate).has(personId);
    await logEvent(
      tx,
      e,
      "registry",
      `Incluiu ${person.fullName} na lista de eleitores${active ? "" : " (não é sócio ativo na data de referência)"}`,
      userId,
    );
  });
}

export async function updateVoter(actor: Actor, id: string, voterId: string, input: ElectionVoterUpdateInput) {
  await withElection(actor, id, async ({ tx, userId }, e) => {
    const v = await voterOf(tx, e.id, voterId);
    if (input.present !== undefined && input.present !== v.present) {
      await tx.update(schema.electionVoters).set({ present: input.present }).where(eq(schema.electionVoters.id, v.id));
      await logEvent(
        tx,
        e,
        "check_in",
        `${v.name}: a mesa registrou ${input.present ? "presença" : "ausência"}`,
        userId,
      );
    }
    if (input.canBeElected !== undefined && input.canBeElected !== v.canBeElected) {
      await tx
        .update(schema.electionVoters)
        .set({ canBeElected: input.canBeElected })
        .where(eq(schema.electionVoters.id, v.id));
      await logEvent(tx, e, "registry", `${v.name}: pode ser votado = ${input.canBeElected ? "sim" : "não"}`, userId);
    }
  });
}

export async function removeVoter(actor: Actor, id: string, voterId: string) {
  await withElection(actor, id, async ({ tx, userId }, e) => {
    const v = await voterOf(tx, e.id, voterId);
    if ((await participants(tx, e.id)).has(v.id))
      throw notice(
        `${v.name} já participou de indicações ou votações e não pode sair da lista. Use "Pode ser votado = Não".`,
      );
    await tx.delete(schema.electionVoters).where(eq(schema.electionVoters.id, v.id));
    await logEvent(tx, e, "registry", `Removeu ${v.name} da lista de eleitores`, userId);
  });
}

// ---------- Cargos ----------

export async function addOffice(actor: Actor, id: string, input: ElectionOfficeInput) {
  await withElectionBoardOnly(actor, id, async ({ tx, orgId, userId }, e) => {
    const [last] = await tx
      .select({ p: max(schema.electionOffices.position) })
      .from(schema.electionOffices)
      .where(eq(schema.electionOffices.electionId, e.id));
    try {
      await tx.insert(schema.electionOffices).values({
        ...input,
        mandateRole: input.mandateRole ?? null,
        organizationId: orgId,
        electionId: e.id,
        position: input.position ?? (last?.p ?? 0) + 1,
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw notice("Já existe um cargo ligado a esse cargo da diretoria");
      throw err;
    }
    await logEvent(tx, e, "registry", `Adicionou o cargo ${input.name} (maioria ${ruleLabel(input.rule)})`, userId);
  });
}

/** Regra e indicações só mudam antes de começar, para não alterar resultados já apurados. */
export async function updateOffice(actor: Actor, id: string, officeId: string, input: ElectionOfficeInput) {
  await withElection(actor, id, async ({ tx, userId }, e) => {
    const { o } = await officeFlow(tx, e, officeId);
    const started = o.started;
    const next = {
      name: input.name,
      position: input.position ?? o.position,
      rule: started ? o.rule : input.rule,
      maxNominations: started ? o.maxNominations : input.maxNominations,
      mandateRole: input.mandateRole === undefined ? o.mandateRole : input.mandateRole,
    };
    const diff = (Object.keys(next) as (keyof typeof next)[])
      .filter((k) => next[k] !== o[k])
      .map((k) => `${k}: "${o[k] ?? ""}" → "${next[k] ?? ""}"`);
    if (!diff.length) return;
    try {
      await tx.update(schema.electionOffices).set(next).where(eq(schema.electionOffices.id, o.id));
    } catch (err) {
      if (isUniqueViolation(err)) throw notice("Já existe um cargo ligado a esse cargo da diretoria");
      throw err;
    }
    await logEvent(tx, e, "registry", `Editou o cargo ${o.name} (${diff.join("; ")})`, userId);
  });
}

export async function removeOffice(actor: Actor, id: string, officeId: string) {
  await withElectionBoardOnly(actor, id, async ({ tx, userId }, e) => {
    const { o } = await officeFlow(tx, e, officeId);
    must(o.workflow.remove);
    await tx.delete(schema.electionOffices).where(eq(schema.electionOffices.id, o.id));
    await logEvent(tx, e, "registry", `Removeu o cargo ${o.name}`, userId);
  });
}

// ---------- Condução ----------

export async function openNominations(actor: Actor, id: string, officeId: string) {
  await withElection(actor, id, async ({ tx, userId }, e) => {
    const { o } = await officeFlow(tx, e, officeId);
    must(o.workflow.openNominations);
    await tx
      .update(schema.electionOffices)
      .set({ nominationStatus: "open" })
      .where(eq(schema.electionOffices.id, o.id));
    await logEvent(
      tx,
      e,
      "voting",
      `${o.name}: abriu indicações (${plural(await presentCount(tx, e.id), "presente", "presentes")})`,
      userId,
    );
  });
}

export async function closeNominations(actor: Actor, id: string, officeId: string) {
  await withElection(actor, id, async ({ tx, userId }, e) => {
    const { o } = await officeFlow(tx, e, officeId);
    const { pending } = must(o.workflow.closeNominations);
    await tx
      .update(schema.electionOffices)
      .set({ nominationStatus: "closed" })
      .where(eq(schema.electionOffices.id, o.id));
    if (pending.length)
      await tx
        .insert(schema.electionCandidacies)
        .values(pending.map((voterId) => ({ officeId: o.id, voterId })))
        .onConflictDoNothing();
    await logEvent(
      tx,
      e,
      "voting",
      `${o.name}: encerrou indicações (${plural(o.nominators, "eleitor indicou", "eleitores indicaram")})`,
      userId,
    );
  });
}

export async function openRound(actor: Actor, id: string, officeId: string) {
  await withElection(actor, id, async ({ tx, orgId, userId }, e) => {
    const { o } = await officeFlow(tx, e, officeId);
    const { number, candidates, accept } = must(o.workflow.openRound);
    if (accept.length)
      await tx
        .insert(schema.electionCandidacies)
        .values(accept.map((voterId) => ({ officeId: o.id, voterId, status: "accepted" as const })))
        .onConflictDoNothing();
    const [round] = await tx
      .insert(schema.electionRounds)
      .values({ organizationId: orgId, electionId: e.id, officeId: o.id, number })
      .returning();
    await tx
      .insert(schema.electionRoundCandidates)
      .values(candidates.map((voterId) => ({ roundId: round!.id, voterId })));
    const present = plural(await presentCount(tx, e.id), "presente", "presentes");
    await logEvent(
      tx,
      e,
      "voting",
      `${o.name}: abriu o ${number}º escrutínio com ${plural(candidates.length, "candidato", "candidatos")} (${present})`,
      userId,
    );
  });
}

export async function closeRound(actor: Actor, id: string, roundId: string) {
  await withElection(actor, id, async ({ tx, userId }, e) => {
    const { offices } = (await electionState(e.id, e.organizationId, tx))!;
    const o = offices.find((x) => x.workflow.closeRound.ok && x.workflow.closeRound.roundId === roundId);
    if (!o) throw notice("Escrutínio não está aberto");
    const round = o.rounds.find((r) => r.id === roundId)!;
    await tx.update(schema.electionRounds).set({ open: false }).where(eq(schema.electionRounds.id, round.id));
    const r = await roundResult(tx, round, o.rule);
    const [att] = await tx
      .select({ n: count() })
      .from(schema.electionAttendance)
      .where(eq(schema.electionAttendance.roundId, round.id));
    if (att!.n !== r.total) throw new Error(`Escrutínio ${round.id}: ${r.total} votos para ${att!.n} comparecimentos`);
    const score = r.lines.map((l) => `${l.name} ${l.votes}`).join(", ");
    await logEvent(
      tx,
      e,
      "voting",
      `${o.name}: fechou o ${round.number}º escrutínio — ${plural(r.total, "voto", "votos")} (${score}, brancos ${r.blank})`,
      userId,
    );
  });
}

export async function elect(actor: Actor, id: string, officeId: string, voterId: string, note?: string) {
  await withElection(actor, id, async ({ tx, userId }, e) => {
    const { s, o } = await officeFlow(tx, e, officeId);
    const v = await voterOf(tx, e.id, voterId);
    const problem = electProblem(o, s, v);
    if (problem) throw notice(problem);
    // Sem vencedor pela regra, quem decide é a Mesa: o registro e o relatório dizem isso, com o critério.
    const byMesa = o.workflow.next.kind === "elect" && !o.workflow.next.byRule;
    const electedNote = byMesa ? note || null : null;
    await tx
      .update(schema.electionOffices)
      .set({ electedVoterId: v.id, electedAt: new Date(), electedNote })
      .where(eq(schema.electionOffices.id, o.id));
    await logEvent(
      tx,
      e,
      "voting",
      byMesa
        ? `${o.name}: a mesa decidiu por ${v.name}${electedNote ? ` (critério: ${electedNote})` : ""}`
        : `${o.name}: confirmou a eleição de ${v.name}`,
      userId,
    );
  });
}

/** Eleição por aclamação do único candidato aceito, sem Escrutínio. O registro e o relatório dizem isso. */
export async function acclaimOffice(actor: Actor, id: string, officeId: string) {
  await withElection(actor, id, async ({ tx, userId }, e) => {
    const { o } = await officeFlow(tx, e, officeId);
    const { voter } = must(o.workflow.acclaim);
    await tx
      .update(schema.electionOffices)
      .set({ electedVoterId: voter.id, electedAt: new Date(), electedNote: "aclamação (candidato único)" })
      .where(eq(schema.electionOffices.id, o.id));
    await logEvent(tx, e, "voting", `${o.name}: eleição de ${voter.name} por aclamação (candidato único)`, userId);
  });
}

/** Aceite do indicado; vale para o próximo escrutínio. */
export async function setCandidacy(
  actor: Actor,
  id: string,
  officeId: string,
  voterId: string,
  status: "pending" | "accepted" | "declined",
) {
  await withElectionBoardOnly(actor, id, async ({ tx, userId }, e) => {
    const { o } = await officeFlow(tx, e, officeId);
    const v = await voterOf(tx, e.id, voterId);
    must(o.workflow.setCandidacy);
    const changed = await tx
      .update(schema.electionCandidacies)
      .set({ status })
      .where(and(eq(schema.electionCandidacies.officeId, o.id), eq(schema.electionCandidacies.voterId, v.id)))
      .returning();
    const label = { pending: "sem resposta", accepted: "aceitou", declined: "declinou" }[status];
    if (changed.length) await logEvent(tx, e, "voting", `${o.name}: ${v.name} ${label}`, userId);
  });
}

/** Inclusão manual (ex.: quem não foi indicado ou mudou de ideia e aceitou concorrer). */
export async function includeCandidate(actor: Actor, id: string, officeId: string, voterId: string) {
  await withElectionBoardOnly(actor, id, async ({ tx, userId }, e) => {
    const { s, o } = await officeFlow(tx, e, officeId);
    const v = await voterOf(tx, e.id, voterId);
    const problem = includeProblem(o, s, v.id);
    if (problem) throw notice(problem);
    await tx
      .insert(schema.electionCandidacies)
      .values({ officeId: o.id, voterId: v.id, status: "accepted" })
      .onConflictDoUpdate({
        target: [schema.electionCandidacies.officeId, schema.electionCandidacies.voterId],
        set: { status: "accepted" },
      });
    await logEvent(tx, e, "voting", `${o.name}: incluiu a candidatura de ${v.name} manualmente`, userId);
  });
}

/** Apaga escrutínios, votos, candidaturas, indicações e eleito SÓ deste cargo; os demais ficam intactos. */
export async function resetOffice(actor: Actor, id: string, officeId: string) {
  await withElection(actor, id, async ({ tx, userId }, e) => {
    const { o } = await officeFlow(tx, e, officeId);
    must(o.workflow.reset);
    await tx.delete(schema.electionRounds).where(eq(schema.electionRounds.officeId, o.id));
    await tx.delete(schema.electionCandidacies).where(eq(schema.electionCandidacies.officeId, o.id));
    await tx.delete(schema.electionNominations).where(eq(schema.electionNominations.officeId, o.id));
    await tx
      .update(schema.electionOffices)
      .set({ electedVoterId: null, electedAt: null, nominationStatus: null })
      .where(eq(schema.electionOffices.id, o.id));
    await logEvent(
      tx,
      e,
      "voting",
      `${o.name}: REFEZ O CARGO DO ZERO (indicações, escrutínios e votos apagados)`,
      userId,
    );
  });
}

// ---------- Lançar os eleitos na Diretoria ----------

async function boardPreview(q: Q, e: Election, year: number) {
  const [offices, voters, people, board] = await Promise.all([
    q
      .select()
      .from(schema.electionOffices)
      .where(and(eq(schema.electionOffices.electionId, e.id), isNotNull(schema.electionOffices.mandateRole))),
    q.select().from(schema.electionVoters).where(eq(schema.electionVoters.electionId, e.id)),
    q.select().from(schema.people).where(eq(schema.people.organizationId, e.organizationId)),
    q
      .select()
      .from(schema.mandates)
      .where(and(eq(schema.mandates.organizationId, e.organizationId), eq(schema.mandates.year, year))),
  ]);
  return offices
    .filter((o) => o.electedVoterId)
    .sort((a, b) => a.position - b.position)
    .map((o) => {
      const voter = voters.find((v) => v.id === o.electedVoterId)!;
      const person = people.find((p) => p.id === voter.personId);
      const status = boardStatus(person, board, o.mandateRole!);
      return {
        officeId: o.id,
        office: o.name,
        role: o.mandateRole!,
        name: voter.name,
        personId: person?.id ?? null,
        userId: person?.userId ?? null,
        status,
      };
    });
}

/** Situação de cada eleito para entrar na Diretoria do ano. */
export async function boardLaunchPreview(orgId: string, id: string, year: number) {
  const [e] = await db
    .select()
    .from(schema.elections)
    .where(and(eq(schema.elections.id, id), eq(schema.elections.organizationId, orgId)));
  if (!e) throw notice("Eleição não encontrada", 404);
  return boardPreview(db, e, year);
}

/** Lança na Diretoria os eleitos que estão "ok"; devolve quantos entraram. */
export async function launchToBoard(actor: Actor, id: string, year: number) {
  if (!allowedYear(year)) throw notice("Só é possível lançar na diretoria do ano atual ou do próximo.", 400);
  return withElectionBoardOnly(actor, id, async (w, e) => {
    const { tx, orgId, userId } = w;
    // Trava a diretoria antes da prévia: o que ela mostra como "ok" é o que será lançado.
    await lockOrganization(tx, orgId);
    const ok = (await boardPreview(tx, e, year)).filter((r) => r.status === "ok");
    const ids = ok.map((r) => r.userId).filter((u): u is string => !!u);
    const users = ids.length ? await tx.select().from(schema.authUsers).where(inArray(schema.authUsers.id, ids)) : [];
    for (const r of ok) {
      const user = users.find((u) => u.id === r.userId);
      await addMandate(w, { user, person: { id: r.personId!, fullName: r.name }, role: r.role, year });
    }
    if (ok.length)
      await logEvent(
        tx,
        e,
        "registry",
        `Lançou na diretoria de ${year}: ${ok.map((r) => `${r.office} ${r.name}`).join(", ")}`,
        userId,
      );
    return ok.length;
  });
}
