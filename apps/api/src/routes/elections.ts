import { schema } from "@sm/db";
import {
  boardDecides,
  electionCreateSchema,
  electionOfficeSchema,
  electionPhase,
  electionUpdateSchema,
  electionVoterUpdateSchema,
  finalists,
  mandateRoles,
  membershipOn,
  plural,
  roleLabels,
  type OfficeState,
} from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, asc, count, desc, eq, inArray, isNotNull, max, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { audit } from "../audit";
import { db } from "../db";
import {
  eligibleVoters,
  electionState,
  isUniqueViolation,
  lockElection,
  logEvent,
  newVoterCodes,
  notifyElection,
  type LiveKind,
  notice,
  openNomination,
  openRound,
  roundResult,
  type Tx,
} from "../elections";
import type { TenantEnv } from "../tenancy";
import { electionStream } from "../live";
import { addMandate, allowedYear } from "./board";

// Situação de cada eleito para entrar na Diretoria do ano: só os "ok" são lançados.
type BoardStatus = "ok" | "no_person" | "no_access" | "already_in_board" | "role_taken";
async function boardPreview(tx: Tx, e: typeof schema.elections.$inferSelect, year: number) {
  const offices = await tx.select().from(schema.electionOffices).where(and(eq(schema.electionOffices.electionId, e.id), isNotNull(schema.electionOffices.mandateRole)));
  const voters = await tx.select().from(schema.electionVoters).where(eq(schema.electionVoters.electionId, e.id));
  const people = await tx.select().from(schema.people).where(eq(schema.people.organizationId, e.organizationId));
  const board = await tx.select().from(schema.mandates).where(and(eq(schema.mandates.organizationId, e.organizationId), eq(schema.mandates.year, year)));
  return offices
    .filter((o) => o.electedVoterId)
    .sort((a, b) => a.position - b.position)
    .map((o) => {
      const voter = voters.find((v) => v.id === o.electedVoterId)!;
      const person = people.find((p) => p.id === voter.personId);
      const status: BoardStatus = !person
        ? "no_person"
        : !person.userId
          ? "no_access"
          : board.some((m) => m.userId === person.userId)
            ? "already_in_board"
            : board.some((m) => m.role === o.mandateRole)
              ? "role_taken"
              : "ok";
      return { officeId: o.id, office: o.name, role: o.mandateRole!, name: voter.name, personId: person?.id ?? null, userId: person?.userId ?? null, status };
    });
}
const yearQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100) });

const idParam = z.object({ id: z.uuid() });
const officeParam = z.object({ id: z.uuid(), officeId: z.uuid() });
const voterParam = z.object({ id: z.uuid(), voterId: z.uuid() });
const roundParam = z.object({ id: z.uuid(), roundId: z.uuid() });
const voterBody = z.object({ voterId: z.uuid() });
const ruleLabel = (r: string) => (r === "simple" ? "simples" : "absoluta");

// ---------- Peças comuns ----------
async function activePeople(tx: Tx, orgId: string, date: string) {
  const memberships = await tx.select().from(schema.memberships).where(eq(schema.memberships.organizationId, orgId));
  return new Set([...Map.groupBy(memberships, (m) => m.personId)].filter(([, h]) => membershipOn(h, date)?.type === "active").map(([id]) => id));
}

async function officeOf(tx: Tx, electionId: string, officeId: string) {
  const [o] = await tx.select().from(schema.electionOffices).where(and(eq(schema.electionOffices.id, officeId), eq(schema.electionOffices.electionId, electionId)));
  if (!o) throw notice("Cargo inexistente", 404);
  return o;
}

async function voterOf(tx: Tx, electionId: string, voterId: string) {
  const [v] = await tx.select().from(schema.electionVoters).where(and(eq(schema.electionVoters.id, voterId), eq(schema.electionVoters.electionId, electionId)));
  if (!v) throw notice("Eleitor inexistente", 404);
  return v;
}

// Cargo "iniciado" = já teve indicação ou escrutínio: regra e indicações ficam fixas e ele não pode ser removido.
async function officeStarted(tx: Tx, office: typeof schema.electionOffices.$inferSelect) {
  if (office.nominationStatus) return true;
  const [r] = await tx.select({ n: count() }).from(schema.electionRounds).where(eq(schema.electionRounds.officeId, office.id));
  return r!.n > 0;
}

async function anyOfficeStarted(tx: Tx, electionId: string) {
  const offices = await tx.select().from(schema.electionOffices).where(eq(schema.electionOffices.electionId, electionId));
  for (const o of offices) if (await officeStarted(tx, o)) return true;
  return false;
}

// Quem já votou, concorreu, indicou, foi indicado ou foi eleito não pode ser removido: mudaria o histórico.
async function participants(tx: Tx, electionId: string) {
  const roundOf = eq(schema.electionRounds.electionId, electionId);
  const officeOf = eq(schema.electionOffices.electionId, electionId);
  const [att, cands, noms, elected] = await Promise.all([
    tx.select({ v: schema.electionAttendance.voterId }).from(schema.electionAttendance).innerJoin(schema.electionRounds, eq(schema.electionRounds.id, schema.electionAttendance.roundId)).where(roundOf),
    tx.select({ v: schema.electionRoundCandidates.voterId }).from(schema.electionRoundCandidates).innerJoin(schema.electionRounds, eq(schema.electionRounds.id, schema.electionRoundCandidates.roundId)).where(roundOf),
    tx
      .select({ a: schema.electionNominations.nominatorId, b: schema.electionNominations.nomineeId })
      .from(schema.electionNominations)
      .innerJoin(schema.electionOffices, eq(schema.electionOffices.id, schema.electionNominations.officeId))
      .where(officeOf),
    tx.select({ v: schema.electionOffices.electedVoterId }).from(schema.electionOffices).where(and(officeOf, isNotNull(schema.electionOffices.electedVoterId))),
  ]);
  return new Set([...att.map((r) => r.v), ...cands.map((r) => r.v), ...noms.flatMap((r) => [r.a, r.b]), ...elected.map((r) => r.v!)]);
}

// Inclui os sócios ativos na data que ainda não estão na lista. Ninguém é removido: quem deixou de ser ativo só é apontado.
async function syncVoters(tx: Tx, e: typeof schema.elections.$inferSelect, userId: string) {
  const active = await activePeople(tx, e.organizationId, e.referenceDate);
  const voters = await tx.select().from(schema.electionVoters).where(eq(schema.electionVoters.electionId, e.id));
  const listed = new Set(voters.map((v) => v.personId));
  const toAdd = active.size
    ? (await tx.select({ id: schema.people.id, name: schema.people.fullName }).from(schema.people).where(inArray(schema.people.id, [...active]))).filter((p) => !listed.has(p.id))
    : [];
  if (toAdd.length) {
    const codes = await newVoterCodes(tx, toAdd.length);
    await tx.insert(schema.electionVoters).values(toAdd.map((p, i) => ({ organizationId: e.organizationId, electionId: e.id, personId: p.id, name: p.name, code: codes[i]! })));
    await logEvent(tx, e, "registry", `Atualizou a lista pelo cadastro: ${plural(toAdd.length, "eleitor incluído", "eleitores incluídos")}`, userId);
  }
  const notActive = voters.filter((v) => v.personId && !active.has(v.personId)).map((v) => v.name);
  return { added: toAdd.length, notActive };
}

// Só uma etapa (indicação ou escrutínio) aberta por vez em cada eleição.
async function requireFree(tx: Tx, electionId: string) {
  if (await openRound(tx, electionId)) throw notice("Já existe um escrutínio aberto nesta eleição");
  if (await openNomination(tx, electionId)) throw notice("Há indicações abertas nesta eleição");
}
const presentCount = async (tx: Tx, electionId: string) =>
  (await tx.select({ n: count() }).from(schema.electionVoters).where(and(eq(schema.electionVoters.electionId, electionId), eq(schema.electionVoters.present, true))))[0]!.n;

const isEligible = async (tx: Tx, electionId: string, voterId: string) => (await eligibleVoters(tx, electionId)).some((v) => v.id === voterId);

// Transação com a eleição travada para a mesa.
// Toda escrita da mesa avisa as telas abertas (o aviso só sai se a transação for confirmada).
type ElectionWrite<T> = (tx: Tx, e: typeof schema.elections.$inferSelect) => Promise<T>;
const writeElection = <T>(kind: LiveKind, orgId: string, electionId: string, fn: ElectionWrite<T>) =>
  db.transaction(async (tx) => {
    const e = await lockElection(tx, electionId, "update", orgId);
    const result = await fn(tx, e);
    await notifyElection(tx, e.id, kind);
    return result;
  });
// Muda o que o celular mostra (etapa, presença, elegíveis, nomes): avisa todas as telas.
const withElection = <T>(orgId: string, electionId: string, fn: ElectionWrite<T>) => writeElection("stage", orgId, electionId, fn);
// Só a mesa e o telão veem (aceites, cargos novos, lista antes de começar, Diretoria): os celulares não são acordados.
const withElectionBoardOnly = <T>(orgId: string, electionId: string, fn: ElectionWrite<T>) => writeElection("progress", orgId, electionId, fn);

export const electionRoutes = new Hono<TenantEnv>()
  // ---------- Eleições ----------
  .get("/", async (c) => {
    const { orgId } = c.var;
    const [elections, offices, rounds, voters] = await Promise.all([
      db.select().from(schema.elections).where(eq(schema.elections.organizationId, orgId)).orderBy(desc(schema.elections.createdAt)),
      db.select().from(schema.electionOffices).where(eq(schema.electionOffices.organizationId, orgId)),
      db.selectDistinct({ officeId: schema.electionRounds.officeId }).from(schema.electionRounds).where(eq(schema.electionRounds.organizationId, orgId)),
      db
        .select({ electionId: schema.electionVoters.electionId, n: count() })
        .from(schema.electionVoters)
        .where(eq(schema.electionVoters.organizationId, orgId))
        .groupBy(schema.electionVoters.electionId),
    ]);
    const withRounds = new Set(rounds.map((r) => r.officeId));
    const votersOf = new Map(voters.map((v) => [v.electionId, v.n]));
    return c.json(
      elections.map((e) => {
        const own = offices.filter((o) => o.electionId === e.id);
        const states = own.map<OfficeState>((o) => (o.electedVoterId ? "done" : o.nominationStatus || withRounds.has(o.id) ? "waiting" : "not_started"));
        return { ...e, phase: electionPhase(states), offices: own.length, filled: own.filter((o) => o.electedVoterId).length, voters: votersOf.get(e.id) ?? 0 };
      }),
    );
  })

  // Cria com a foto dos sócios ativos na data e os cargos padrão (os da diretoria) ou os de outra eleição.
  .post("/", zValidator("json", electionCreateSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const { name, referenceDate, copyFrom } = c.req.valid("json");
    const id = await db.transaction(async (tx) => {
      const [e] = await tx.insert(schema.elections).values({ organizationId: orgId, name, referenceDate }).returning();
      let offices: { name: string; position: number; rule: "absolute" | "simple"; maxNominations: number; mandateRole: (typeof mandateRoles)[number] | null }[];
      if (copyFrom) {
        const [base] = await tx.select().from(schema.elections).where(and(eq(schema.elections.id, copyFrom), eq(schema.elections.organizationId, orgId)));
        if (!base) throw notice("Eleição de origem não encontrada", 404);
        offices = await tx
          .select({ name: schema.electionOffices.name, position: schema.electionOffices.position, rule: schema.electionOffices.rule, maxNominations: schema.electionOffices.maxNominations, mandateRole: schema.electionOffices.mandateRole })
          .from(schema.electionOffices)
          .where(eq(schema.electionOffices.electionId, base.id));
      } else {
        offices = mandateRoles.map((role, i) => ({ name: roleLabels[role], position: i + 1, rule: "absolute" as const, maxNominations: 3, mandateRole: role }));
      }
      if (offices.length) await tx.insert(schema.electionOffices).values(offices.map((o) => ({ ...o, organizationId: orgId, electionId: e!.id })));
      await logEvent(tx, e!, "registry", copyFrom ? "Criou a eleição copiando os cargos de outra eleição" : "Criou a eleição com os cargos da diretoria", mandate.userId);
      await syncVoters(tx, e!, mandate.userId);
      return e!.id;
    });
    return c.json({ id }, 201);
  })

  .get("/:id", zValidator("param", idParam), async (c) => {
    const state = await electionState(c.req.valid("param").id, c.var.orgId);
    return state ? c.json(state) : c.json({ error: "not_found" }, 404);
  })

  .patch("/:id", zValidator("param", idParam), zValidator("json", electionUpdateSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const input = c.req.valid("json");
    const result = await withElection(orgId, c.req.valid("param").id, async (tx, e) => {
      if (input.name && input.name !== e.name) {
        await tx.update(schema.elections).set({ name: input.name }).where(eq(schema.elections.id, e.id));
        await logEvent(tx, e, "registry", `Renomeou a eleição de "${e.name}" para "${input.name}"`, mandate.userId);
      }
      if (input.referenceDate && input.referenceDate !== e.referenceDate) {
        if (await anyOfficeStarted(tx, e.id)) throw notice("A votação já começou: a data de referência não muda mais.");
        const [updated] = await tx.update(schema.elections).set({ referenceDate: input.referenceDate }).where(eq(schema.elections.id, e.id)).returning();
        await logEvent(tx, e, "registry", `Mudou a data de referência para ${input.referenceDate.split("-").reverse().join("/")}`, mandate.userId);
        return syncVoters(tx, updated!, mandate.userId);
      }
      return { added: 0, notActive: [] as string[] };
    });
    return c.json(result);
  })

  // Só antes de começar: depois, a eleição faz parte do histórico.
  .delete("/:id", zValidator("param", idParam), async (c) => {
    // Avisa todas as telas: o celular de quem tinha código desta eleição precisa sair da tela de espera.
    const { orgId, mandate } = c.var;
    await withElection(orgId, c.req.valid("param").id, async (tx, e) => {
      if (await anyOfficeStarted(tx, e.id)) throw notice("A votação desta eleição já começou, por isso ela não pode ser excluída.");
      await tx.delete(schema.elections).where(eq(schema.elections.id, e.id));
      await audit(tx, { organizationId: orgId, userId: mandate.userId, entity: "election", entityId: e.id, action: "delete", before: e });
    });
    return c.json({ ok: true });
  })

  .post("/:id/sync", zValidator("param", idParam), async (c) => {
    const { orgId, mandate } = c.var;
    const result = await withElectionBoardOnly(orgId, c.req.valid("param").id, async (tx, e) => {
      if (await anyOfficeStarted(tx, e.id)) throw notice("A votação já começou: inclua novos eleitores um a um.");
      return syncVoters(tx, e, mandate.userId);
    });
    return c.json(result);
  })

  // Avisos ao vivo para painel, cadastro e telão: etapas e cada voto ou indicação.
  .get("/:id/stream", zValidator("param", idParam), async (c) => {
    const [e] = await db
      .select({ id: schema.elections.id })
      .from(schema.elections)
      .where(and(eq(schema.elections.id, c.req.valid("param").id), eq(schema.elections.organizationId, c.var.orgId)));
    if (!e) return c.json({ error: "not_found" }, 404);
    return electionStream(c, e.id, ["stage", "progress"]);
  })

  .get("/:id/events", zValidator("param", idParam), async (c) => {
    const rows = await db
      .select({ id: schema.electionEvents.id, at: schema.electionEvents.at, kind: schema.electionEvents.kind, text: schema.electionEvents.text, by: sql<string | null>`coalesce(nullif(${schema.authUsers.name}, ''), ${schema.authUsers.displayUsername}, ${schema.authUsers.email})` })
      .from(schema.electionEvents)
      .leftJoin(schema.authUsers, eq(schema.authUsers.id, schema.electionEvents.userId))
      .where(and(eq(schema.electionEvents.electionId, c.req.valid("param").id), eq(schema.electionEvents.organizationId, c.var.orgId)))
      .orderBy(desc(schema.electionEvents.at), desc(schema.electionEvents.id));
    return c.json(rows);
  })

  // ---------- Eleitores ----------
  // Lista com código e situação, mais as pessoas do cadastro que podem ser incluídas.
  .get("/:id/voters", zValidator("param", idParam), async (c) => {
    const { orgId } = c.var;
    const result = await db.transaction(async (tx) => {
      const [e] = await tx.select().from(schema.elections).where(and(eq(schema.elections.id, c.req.valid("param").id), eq(schema.elections.organizationId, orgId)));
      if (!e) return null;
      const [voters, people, active, part] = await Promise.all([
        tx.select().from(schema.electionVoters).where(eq(schema.electionVoters.electionId, e.id)).orderBy(asc(schema.electionVoters.name)),
        tx.select({ id: schema.people.id, fullName: schema.people.fullName, phone: schema.people.phone }).from(schema.people).where(eq(schema.people.organizationId, orgId)).orderBy(asc(schema.people.fullName)),
        activePeople(tx, orgId, e.referenceDate),
        participants(tx, e.id),
      ]);
      const listed = new Set(voters.map((v) => v.personId));
      const phoneOf = new Map(people.map((p) => [p.id, p.phone]));
      return {
        voters: voters.map(({ organizationId: _o, electionId: _e, ...v }) => ({
          ...v,
          phone: v.personId ? (phoneOf.get(v.personId) ?? null) : null,
          activeOnDate: !!v.personId && active.has(v.personId),
          participated: part.has(v.id),
        })),
        others: people.filter((p) => !listed.has(p.id)).map((p) => ({ id: p.id, fullName: p.fullName, active: active.has(p.id) })),
      };
    });
    return result ? c.json(result) : c.json({ error: "not_found" }, 404);
  })

  // Inclusão manual, só de pessoas do cadastro. Quem não é sócio ativo na data entra com registro disso.
  .post("/:id/voters", zValidator("param", idParam), zValidator("json", z.object({ personId: z.uuid() })), async (c) => {
    const { orgId, mandate } = c.var;
    const { personId } = c.req.valid("json");
    await withElection(orgId, c.req.valid("param").id, async (tx, e) => {
      const [person] = await tx.select().from(schema.people).where(and(eq(schema.people.id, personId), eq(schema.people.organizationId, orgId)));
      if (!person) throw notice("Pessoa não encontrada", 404);
      const [code] = await newVoterCodes(tx, 1);
      try {
        await tx.insert(schema.electionVoters).values({ organizationId: orgId, electionId: e.id, personId, name: person.fullName, code: code! });
      } catch (err) {
        if (isUniqueViolation(err)) throw notice(`${person.fullName} já está na lista de eleitores`);
        throw err;
      }
      const active = (await activePeople(tx, orgId, e.referenceDate)).has(personId);
      await logEvent(tx, e, "registry", `Incluiu ${person.fullName} na lista de eleitores${active ? "" : " (não é sócio ativo na data de referência)"}`, mandate.userId);
    });
    return c.json({ ok: true }, 201);
  })

  .patch("/:id/voters/:voterId", zValidator("param", voterParam), zValidator("json", electionVoterUpdateSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const { id, voterId } = c.req.valid("param");
    const input = c.req.valid("json");
    await withElection(orgId, id, async (tx, e) => {
      const v = await voterOf(tx, e.id, voterId);
      if (input.present !== undefined && input.present !== v.present) {
        await tx.update(schema.electionVoters).set({ present: input.present }).where(eq(schema.electionVoters.id, v.id));
        await logEvent(tx, e, "check_in", `${v.name} marcado(a) como ${input.present ? "presente" : "ausente"} pela mesa`, mandate.userId);
      }
      if (input.canBeElected !== undefined && input.canBeElected !== v.canBeElected) {
        await tx.update(schema.electionVoters).set({ canBeElected: input.canBeElected }).where(eq(schema.electionVoters.id, v.id));
        await logEvent(tx, e, "registry", `${v.name}: pode ser votado = ${input.canBeElected ? "sim" : "não"}`, mandate.userId);
      }
    });
    return c.json({ ok: true });
  })

  .delete("/:id/voters/:voterId", zValidator("param", voterParam), async (c) => {
    const { orgId, mandate } = c.var;
    const { id, voterId } = c.req.valid("param");
    await withElection(orgId, id, async (tx, e) => {
      const v = await voterOf(tx, e.id, voterId);
      if ((await participants(tx, e.id)).has(v.id))
        throw notice(`${v.name} já participou de indicações ou votações e não pode ser removido(a). Use "Pode ser votado = Não".`);
      await tx.delete(schema.electionVoters).where(eq(schema.electionVoters.id, v.id));
      await logEvent(tx, e, "registry", `Removeu ${v.name} da lista de eleitores`, mandate.userId);
    });
    return c.json({ ok: true });
  })

  // ---------- Cargos ----------
  .post("/:id/offices", zValidator("param", idParam), zValidator("json", electionOfficeSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const input = c.req.valid("json");
    await withElectionBoardOnly(orgId, c.req.valid("param").id, async (tx, e) => {
      const [last] = await tx.select({ p: max(schema.electionOffices.position) }).from(schema.electionOffices).where(eq(schema.electionOffices.electionId, e.id));
      try {
        await tx.insert(schema.electionOffices).values({ ...input, mandateRole: input.mandateRole ?? null, organizationId: orgId, electionId: e.id, position: input.position ?? (last?.p ?? 0) + 1 });
      } catch (err) {
        if (isUniqueViolation(err)) throw notice("Já existe um cargo ligado a esse cargo da diretoria");
        throw err;
      }
      await logEvent(tx, e, "registry", `Adicionou o cargo ${input.name} (maioria ${ruleLabel(input.rule)})`, mandate.userId);
    });
    return c.json({ ok: true }, 201);
  })

  // Regra e indicações só mudam antes de começar, para não alterar resultados já apurados.
  .patch("/:id/offices/:officeId", zValidator("param", officeParam), zValidator("json", electionOfficeSchema), async (c) => {
    const { orgId, mandate } = c.var;
    const { id, officeId } = c.req.valid("param");
    const input = c.req.valid("json");
    await withElection(orgId, id, async (tx, e) => {
      const o = await officeOf(tx, e.id, officeId);
      const started = await officeStarted(tx, o);
      const next = {
        name: input.name,
        position: input.position ?? o.position,
        rule: started ? o.rule : input.rule,
        maxNominations: started ? o.maxNominations : input.maxNominations,
        mandateRole: input.mandateRole === undefined ? o.mandateRole : input.mandateRole,
      };
      const diff = (Object.keys(next) as (keyof typeof next)[]).filter((k) => next[k] !== o[k]).map((k) => `${k}: "${o[k] ?? ""}" → "${next[k] ?? ""}"`);
      if (!diff.length) return;
      try {
        await tx.update(schema.electionOffices).set(next).where(eq(schema.electionOffices.id, o.id));
      } catch (err) {
        if (isUniqueViolation(err)) throw notice("Já existe um cargo ligado a esse cargo da diretoria");
        throw err;
      }
      await logEvent(tx, e, "registry", `Editou o cargo ${o.name} (${diff.join("; ")})`, mandate.userId);
    });
    return c.json({ ok: true });
  })

  .delete("/:id/offices/:officeId", zValidator("param", officeParam), async (c) => {
    const { orgId, mandate } = c.var;
    const { id, officeId } = c.req.valid("param");
    await withElectionBoardOnly(orgId, id, async (tx, e) => {
      const o = await officeOf(tx, e.id, officeId);
      if (await officeStarted(tx, o)) throw notice(`A votação de ${o.name} já começou. Para recomeçar, use "Refazer cargo do zero" no Painel.`);
      await tx.delete(schema.electionOffices).where(eq(schema.electionOffices.id, o.id));
      await logEvent(tx, e, "registry", `Removeu o cargo ${o.name}`, mandate.userId);
    });
    return c.json({ ok: true });
  })

  // ---------- Condução ----------
  .post("/:id/offices/:officeId/nominations/open", zValidator("param", officeParam), async (c) => {
    const { orgId, mandate } = c.var;
    const { id, officeId } = c.req.valid("param");
    await withElection(orgId, id, async (tx, e) => {
      const o = await officeOf(tx, e.id, officeId);
      if (o.electedVoterId || o.nominationStatus || o.maxNominations === 0) throw notice("Indicações indisponíveis para este cargo");
      await requireFree(tx, e.id);
      await tx.update(schema.electionOffices).set({ nominationStatus: "open" }).where(eq(schema.electionOffices.id, o.id));
      await logEvent(tx, e, "voting", `${o.name}: abriu indicações (${plural(await presentCount(tx, e.id), "presente", "presentes")})`, mandate.userId);
    });
    return c.json({ ok: true });
  })

  .post("/:id/offices/:officeId/nominations/close", zValidator("param", officeParam), async (c) => {
    const { orgId, mandate } = c.var;
    const { id, officeId } = c.req.valid("param");
    await withElection(orgId, id, async (tx, e) => {
      const o = await officeOf(tx, e.id, officeId);
      if (o.nominationStatus !== "open") throw notice("Indicações não estão abertas");
      await tx.update(schema.electionOffices).set({ nominationStatus: "closed" }).where(eq(schema.electionOffices.id, o.id));
      // Todo indicado elegível fica pendente; só entra na cédula depois que a mesa registra o aceite.
      const noms = await tx.select().from(schema.electionNominations).where(eq(schema.electionNominations.officeId, o.id));
      const eligible = new Set((await eligibleVoters(tx, e.id)).map((v) => v.id));
      const nominees = [...new Set(noms.map((n) => n.nomineeId))].filter((v) => eligible.has(v));
      if (nominees.length) await tx.insert(schema.electionCandidacies).values(nominees.map((voterId) => ({ officeId: o.id, voterId }))).onConflictDoNothing();
      const n = new Set(noms.map((x) => x.nominatorId)).size;
      await logEvent(tx, e, "voting", `${o.name}: encerrou indicações (${plural(n, "eleitor indicou", "eleitores indicaram")})`, mandate.userId);
    });
    return c.json({ ok: true });
  })

  .post("/:id/offices/:officeId/rounds", zValidator("param", officeParam), async (c) => {
    const { orgId, mandate } = c.var;
    const { id, officeId } = c.req.valid("param");
    await withElection(orgId, id, async (tx, e) => {
      const o = await officeOf(tx, e.id, officeId);
      if (o.electedVoterId) throw notice("Cargo já preenchido");
      await requireFree(tx, e.id);
      const [last] = await tx.select().from(schema.electionRounds).where(eq(schema.electionRounds.officeId, o.id)).orderBy(desc(schema.electionRounds.number)).limit(1);
      const number = (last?.number ?? 0) + 1;
      if (number > 3) throw notice("Limite de 3 escrutínios. Confirme o eleito ou refaça o cargo.");
      if (number === 1 && o.maxNominations > 0 && o.nominationStatus !== "closed") throw notice("Feche as indicações antes");
      const eligible = await eligibleVoters(tx, e.id);
      // Sem etapa de indicação: todos os elegíveis concorrem.
      if (number === 1 && o.maxNominations === 0 && eligible.length) {
        await tx.insert(schema.electionCandidacies).values(eligible.map((v) => ({ officeId: o.id, voterId: v.id, status: "accepted" as const }))).onConflictDoNothing();
      }
      const accepted = new Set(
        (await tx.select().from(schema.electionCandidacies).where(and(eq(schema.electionCandidacies.officeId, o.id), eq(schema.electionCandidacies.status, "accepted")))).map((k) => k.voterId),
      );
      let ids = eligible.map((v) => v.id).filter((v) => accepted.has(v));
      if (number === 3) {
        // Quem declinou ou ficou inelegível sai antes do corte: os finalistas são os 2 mais votados que restam.
        const fin = new Set(finalists((await roundResult(tx, last!, o.rule)).lines.filter((l) => ids.includes(l.id))));
        ids = ids.filter((v) => fin.has(v));
      }
      if (!ids.length) throw notice("Nenhum candidato disponível");
      const [round] = await tx.insert(schema.electionRounds).values({ organizationId: orgId, electionId: e.id, officeId: o.id, number }).returning();
      await tx.insert(schema.electionRoundCandidates).values(ids.map((voterId) => ({ roundId: round!.id, voterId })));
      await logEvent(
        tx,
        e,
        "voting",
        `${o.name}: abriu o ${number}º escrutínio com ${plural(ids.length, "candidato", "candidatos")} (${plural(await presentCount(tx, e.id), "presente", "presentes")})`,
        mandate.userId,
      );
    });
    return c.json({ ok: true });
  })

  .post("/:id/rounds/:roundId/close", zValidator("param", roundParam), async (c) => {
    const { orgId, mandate } = c.var;
    const { id, roundId } = c.req.valid("param");
    await withElection(orgId, id, async (tx, e) => {
      const [row] = await tx
        .select({ round: schema.electionRounds, office: schema.electionOffices })
        .from(schema.electionRounds)
        .innerJoin(schema.electionOffices, eq(schema.electionOffices.id, schema.electionRounds.officeId))
        .where(and(eq(schema.electionRounds.id, roundId), eq(schema.electionRounds.electionId, e.id), eq(schema.electionRounds.open, true)));
      if (!row) throw notice("Escrutínio não está aberto");
      await tx.update(schema.electionRounds).set({ open: false }).where(eq(schema.electionRounds.id, row.round.id));
      const r = await roundResult(tx, row.round, row.office.rule);
      const [att] = await tx.select({ n: count() }).from(schema.electionAttendance).where(eq(schema.electionAttendance.roundId, row.round.id));
      if (att!.n !== r.total) throw new Error(`Escrutínio ${row.round.id}: ${r.total} votos para ${att!.n} comparecimentos`);
      const score = r.lines.map((l) => `${l.name} ${l.votes}`).join(", ");
      await logEvent(tx, e, "voting", `${row.office.name}: fechou o ${row.round.number}º escrutínio — ${plural(r.total, "voto", "votos")} (${score}, brancos ${r.blank})`, mandate.userId);
    });
    return c.json({ ok: true });
  })

  .post("/:id/offices/:officeId/elect", zValidator("param", officeParam), zValidator("json", voterBody), async (c) => {
    const { orgId, mandate } = c.var;
    const { id, officeId } = c.req.valid("param");
    await withElection(orgId, id, async (tx, e) => {
      const o = await officeOf(tx, e.id, officeId);
      const v = await voterOf(tx, e.id, c.req.valid("json").voterId);
      if (o.electedVoterId) throw notice("Cargo já preenchido");
      // Só vale o último escrutínio do cargo, já apurado.
      const [last] = await tx.select().from(schema.electionRounds).where(eq(schema.electionRounds.officeId, o.id)).orderBy(desc(schema.electionRounds.number)).limit(1);
      if (!last || last.open) throw notice("Apure o escrutínio antes de confirmar o eleito");
      const r = await roundResult(tx, last, o.rule);
      if (!r.lines.some((l) => l.id === v.id)) throw notice("Esta pessoa não concorreu no último escrutínio deste cargo");
      if (r.elected !== v.id && !boardDecides(r, o.rule, last.number)) throw notice("Pela regra, esta pessoa não venceu o escrutínio");
      const [k] = await tx.select().from(schema.electionCandidacies).where(and(eq(schema.electionCandidacies.officeId, o.id), eq(schema.electionCandidacies.voterId, v.id)));
      if (k?.status === "declined") throw notice(`${v.name} declinou o cargo`);
      if (!(await isEligible(tx, e.id, v.id))) throw notice(`${v.name} não está elegível (já eleito(a) para outro cargo ou marcado como não votável)`);
      await tx.update(schema.electionOffices).set({ electedVoterId: v.id, electedAt: new Date() }).where(eq(schema.electionOffices.id, o.id));
      await logEvent(tx, e, "voting", `${o.name}: confirmou ${v.name} como eleito(a)`, mandate.userId);
    });
    return c.json({ ok: true });
  })

  // Aceite do indicado; vale para o próximo escrutínio.
  .put("/:id/offices/:officeId/candidacies/:voterId", zValidator("param", officeParam.extend({ voterId: z.uuid() })), zValidator("json", z.object({ status: z.enum(["pending", "accepted", "declined"]) })), async (c) => {
    const { orgId, mandate } = c.var;
    const { id, officeId, voterId } = c.req.valid("param");
    const { status } = c.req.valid("json");
    await withElectionBoardOnly(orgId, id, async (tx, e) => {
      const o = await officeOf(tx, e.id, officeId);
      const v = await voterOf(tx, e.id, voterId);
      const changed = await tx
        .update(schema.electionCandidacies)
        .set({ status })
        .where(and(eq(schema.electionCandidacies.officeId, o.id), eq(schema.electionCandidacies.voterId, v.id)))
        .returning();
      const label = { pending: "sem resposta", accepted: "aceitou", declined: "declinou" }[status];
      if (changed.length) await logEvent(tx, e, "voting", `${o.name}: ${v.name} ${label}`, mandate.userId);
    });
    return c.json({ ok: true });
  })

  // Inclusão manual (ex.: quem não foi indicado ou mudou de ideia e aceitou concorrer).
  .post("/:id/offices/:officeId/candidates", zValidator("param", officeParam), zValidator("json", voterBody), async (c) => {
    const { orgId, mandate } = c.var;
    const { id, officeId } = c.req.valid("param");
    await withElectionBoardOnly(orgId, id, async (tx, e) => {
      const o = await officeOf(tx, e.id, officeId);
      const v = await voterOf(tx, e.id, c.req.valid("json").voterId);
      if (o.electedVoterId) throw notice("Cargo já preenchido");
      const rounds = await tx.select().from(schema.electionRounds).where(eq(schema.electionRounds.officeId, o.id));
      if (rounds.some((r) => r.open)) throw notice("Feche o escrutínio antes");
      if (rounds.length >= 2) throw notice("Só é possível incluir candidatos antes do 2º escrutínio");
      if (!(await isEligible(tx, e.id, v.id))) throw notice("Pessoa não elegível");
      await tx
        .insert(schema.electionCandidacies)
        .values({ officeId: o.id, voterId: v.id, status: "accepted" })
        .onConflictDoUpdate({ target: [schema.electionCandidacies.officeId, schema.electionCandidacies.voterId], set: { status: "accepted" } });
      await logEvent(tx, e, "voting", `${o.name}: incluiu ${v.name} como candidato(a) manualmente`, mandate.userId);
    });
    return c.json({ ok: true });
  })

  // Apaga escrutínios, votos, candidaturas, indicações e eleito SÓ deste cargo; os demais ficam intactos.
  .post("/:id/offices/:officeId/reset", zValidator("param", officeParam), async (c) => {
    const { orgId, mandate } = c.var;
    const { id, officeId } = c.req.valid("param");
    await withElection(orgId, id, async (tx, e) => {
      const o = await officeOf(tx, e.id, officeId);
      await tx.delete(schema.electionRounds).where(eq(schema.electionRounds.officeId, o.id));
      await tx.delete(schema.electionCandidacies).where(eq(schema.electionCandidacies.officeId, o.id));
      await tx.delete(schema.electionNominations).where(eq(schema.electionNominations.officeId, o.id));
      await tx.update(schema.electionOffices).set({ electedVoterId: null, electedAt: null, nominationStatus: null }).where(eq(schema.electionOffices.id, o.id));
      await logEvent(tx, e, "voting", `${o.name}: REFEZ O CARGO DO ZERO (indicações, escrutínios e votos apagados)`, mandate.userId);
    });
    return c.json({ ok: true });
  })

  // ---------- Lançar os eleitos na Diretoria ----------
  .get("/:id/board", zValidator("param", idParam), zValidator("query", yearQuery), async (c) => {
    const rows = await db.transaction(async (tx) => {
      const [e] = await tx.select().from(schema.elections).where(and(eq(schema.elections.id, c.req.valid("param").id), eq(schema.elections.organizationId, c.var.orgId)));
      if (!e) throw notice("Eleição não encontrada", 404);
      return boardPreview(tx, e, c.req.valid("query").year);
    });
    return c.json(rows);
  })

  .post("/:id/board", zValidator("param", idParam), zValidator("json", yearQuery), async (c) => {
    const { orgId, mandate } = c.var;
    const { year } = c.req.valid("json");
    if (!allowedYear(year)) throw notice("Só é possível lançar na diretoria do ano atual ou do próximo.", 400);
    const added = await withElectionBoardOnly(orgId, c.req.valid("param").id, async (tx, e) => {
      // Trava a diretoria do ano: dois cliques ao mesmo tempo não criam dois presidentes.
      await tx.select().from(schema.organizations).where(eq(schema.organizations.id, orgId)).for("update");
      const ok = (await boardPreview(tx, e, year)).filter((r) => r.status === "ok");
      const users = ok.length ? await tx.select().from(schema.authUsers).where(inArray(schema.authUsers.id, ok.map((r) => r.userId!))) : [];
      for (const r of ok) {
        const result = await addMandate(tx, { orgId, byUserId: mandate.userId, user: users.find((u) => u.id === r.userId)!, role: r.role, year });
        if ("error" in result) throw notice(`${r.name} já está na diretoria de ${year}`);
      }
      if (ok.length) await logEvent(tx, e, "registry", `Lançou na diretoria de ${year}: ${ok.map((r) => `${r.office} ${r.name}`).join(", ")}`, mandate.userId);
      return ok.length;
    });
    return c.json({ added });
  });
