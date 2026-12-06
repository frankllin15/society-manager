// Consultas e travas comuns da votação (mesa e eleitor).

import { randomInt } from "node:crypto";
import type { Db } from "@sm/db";
import { schema } from "@sm/db";
import { electionPhase, officeWorkflow, tally, voterCodeAlphabet } from "@sm/shared";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db, type Tx } from "../platform/db";
import { notice } from "../platform/refusal";

type Q = Tx | Db;
type EventKind = (typeof schema.electionEventKind.enumValues)[number];

// O SQLite do SisVoto serializava tudo; aqui cada escrita trava a eleição antes de ler o estado.
// Mesa: FOR UPDATE. Eleitor: FOR SHARE (votos não se bloqueiam entre si, mas esperam a mesa fechar a etapa).
export async function lockElection(tx: Tx, electionId: string, mode: "update" | "share", orgId?: string) {
  const [e] = await tx
    .select()
    .from(schema.elections)
    .where(and(eq(schema.elections.id, electionId), orgId ? eq(schema.elections.organizationId, orgId) : undefined))
    .for(mode);
  if (!e) throw notice("Eleição não encontrada", 404);
  return e;
}

export const logEvent = (
  q: Q,
  e: { id: string; organizationId: string },
  kind: EventKind,
  text: string,
  userId: string | null,
) => q.insert(schema.electionEvents).values({ organizationId: e.organizationId, electionId: e.id, kind, text, userId });

// "stage": o que o celular mostra (etapa, eleito, presença marcada pela mesa, elegíveis, nomes, exclusão da eleição): todas as telas.
// "progress": voto, indicação, credenciamento pelo código e escritas que só a mesa vê (aceites, cargos, Diretoria): só mesa e telão.
// Dentro de uma transação, o Postgres só entrega o aviso no COMMIT.
export type LiveKind = "stage" | "progress";
export const notifyElection = (q: Q, electionId: string, kind: LiveKind) =>
  q.execute(sql`select pg_notify('election', ${`${electionId}:${kind}`})`);

export const isUniqueViolation = (e: unknown) => {
  const err = e as { code?: string; cause?: { code?: string } } | undefined;
  return (err?.code ?? err?.cause?.code) === "23505";
};

export async function openRound(q: Q, electionId: string) {
  const [r] = await q
    .select({
      round: schema.electionRounds,
      officeName: schema.electionOffices.name,
      rule: schema.electionOffices.rule,
    })
    .from(schema.electionRounds)
    .innerJoin(schema.electionOffices, eq(schema.electionOffices.id, schema.electionRounds.officeId))
    .where(and(eq(schema.electionRounds.electionId, electionId), eq(schema.electionRounds.open, true)));
  return r;
}

export async function openNomination(q: Q, electionId: string) {
  const [o] = await q
    .select()
    .from(schema.electionOffices)
    .where(and(eq(schema.electionOffices.electionId, electionId), eq(schema.electionOffices.nominationStatus, "open")));
  return o;
}

// Elegíveis = podem ser votados e não foram eleitos para outro cargo.
export async function eligibleVoters(q: Q, electionId: string) {
  const [voters, elected] = await Promise.all([
    q
      .select({ id: schema.electionVoters.id, name: schema.electionVoters.name })
      .from(schema.electionVoters)
      .where(and(eq(schema.electionVoters.electionId, electionId), eq(schema.electionVoters.canBeElected, true)))
      .orderBy(asc(schema.electionVoters.name)),
    q
      .select({ id: schema.electionOffices.electedVoterId })
      .from(schema.electionOffices)
      .where(and(eq(schema.electionOffices.electionId, electionId), isNotNull(schema.electionOffices.electedVoterId))),
  ]);
  const taken = new Set(elected.map((e) => e.id));
  return voters.filter((v) => !taken.has(v.id));
}

export const roundCandidates = (q: Q, roundId: string) =>
  q
    .select({ id: schema.electionVoters.id, name: schema.electionVoters.name })
    .from(schema.electionRoundCandidates)
    .innerJoin(schema.electionVoters, eq(schema.electionVoters.id, schema.electionRoundCandidates.voterId))
    .where(eq(schema.electionRoundCandidates.roundId, roundId))
    .orderBy(asc(schema.electionVoters.name));

export async function roundResult(q: Q, round: { id: string; number: number }, rule: "absolute" | "simple") {
  const votes = await q
    .select({ c: schema.electionVotes.candidateVoterId })
    .from(schema.electionVotes)
    .where(eq(schema.electionVotes.roundId, round.id));
  const candidates = await roundCandidates(q, round.id);
  return tally({ votes: votes.map((v) => v.c), candidates, rule, round: round.number });
}

// Códigos novos que ainda não existem no banco (o código é único em todas as sociedades).
export async function newVoterCodes(q: Q, n: number) {
  const codes = new Set<string>();
  while (codes.size < n) {
    const batch = Array.from({ length: n - codes.size }, () =>
      Array.from({ length: 6 }, () => voterCodeAlphabet[randomInt(voterCodeAlphabet.length)]).join(""),
    );
    const rows = await q
      .select({ code: schema.electionVoters.code })
      .from(schema.electionVoters)
      .where(inArray(schema.electionVoters.code, batch));
    const taken = new Set(rows.map((r) => r.code));
    for (const c of batch) if (!taken.has(c)) codes.add(c);
  }
  return [...codes];
}

type Stage =
  | {
      kind: "nomination";
      officeId: string;
      officeName: string;
      maxNominations: number;
      done: number;
      missing: string[];
    }
  | {
      kind: "round";
      officeId: string;
      officeName: string;
      roundId: string;
      number: number;
      done: number;
      missing: string[];
    };

// Estado completo da eleição: painel, telão e relatório leem daqui, e os comandos da Mesa conferem o fluxo de cada Cargo nele.
// Escrutínio aberto nunca traz contagem de votos, só quantos já votaram: a tela não pode ligar eleitor a voto.
export async function electionState(electionId: string, orgId: string, q: Q = db) {
  const [election] = await q
    .select()
    .from(schema.elections)
    .where(and(eq(schema.elections.id, electionId), eq(schema.elections.organizationId, orgId)));
  if (!election) return null;
  const officeOf = eq(schema.electionOffices.electionId, electionId);
  const roundOf = eq(schema.electionRounds.electionId, electionId);
  const [offices, voters, rounds, roundCands, candidacies, nominations, attendance, votes] = await Promise.all([
    q
      .select()
      .from(schema.electionOffices)
      .where(officeOf)
      .orderBy(asc(schema.electionOffices.position), asc(schema.electionOffices.id)),
    q
      .select({
        id: schema.electionVoters.id,
        name: schema.electionVoters.name,
        present: schema.electionVoters.present,
        canBeElected: schema.electionVoters.canBeElected,
      })
      .from(schema.electionVoters)
      .where(eq(schema.electionVoters.electionId, electionId))
      .orderBy(asc(schema.electionVoters.name)),
    q.select().from(schema.electionRounds).where(roundOf).orderBy(asc(schema.electionRounds.number)),
    q
      .select({ roundId: schema.electionRoundCandidates.roundId, voterId: schema.electionRoundCandidates.voterId })
      .from(schema.electionRoundCandidates)
      .innerJoin(schema.electionRounds, eq(schema.electionRounds.id, schema.electionRoundCandidates.roundId))
      .where(roundOf),
    q
      .select({
        officeId: schema.electionCandidacies.officeId,
        voterId: schema.electionCandidacies.voterId,
        status: schema.electionCandidacies.status,
      })
      .from(schema.electionCandidacies)
      .innerJoin(schema.electionOffices, eq(schema.electionOffices.id, schema.electionCandidacies.officeId))
      .where(officeOf),
    q
      .select({
        officeId: schema.electionNominations.officeId,
        nominatorId: schema.electionNominations.nominatorId,
        nomineeId: schema.electionNominations.nomineeId,
      })
      .from(schema.electionNominations)
      .innerJoin(schema.electionOffices, eq(schema.electionOffices.id, schema.electionNominations.officeId))
      .where(officeOf),
    q
      .select({ roundId: schema.electionAttendance.roundId, voterId: schema.electionAttendance.voterId })
      .from(schema.electionAttendance)
      .innerJoin(schema.electionRounds, eq(schema.electionRounds.id, schema.electionAttendance.roundId))
      .where(roundOf),
    q
      .select({ roundId: schema.electionVotes.roundId, c: schema.electionVotes.candidateVoterId })
      .from(schema.electionVotes)
      .innerJoin(schema.electionRounds, eq(schema.electionRounds.id, schema.electionVotes.roundId))
      .where(and(roundOf, eq(schema.electionRounds.open, false))),
  ]);

  const nameOf = new Map(voters.map((v) => [v.id, v.name]));
  const present = voters.filter((v) => v.present);
  const electedIds = new Set(offices.map((o) => o.electedVoterId).filter(Boolean));
  const missing = (done: Set<string>) => present.filter((v) => !done.has(v.id)).map((v) => v.name);
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "pt-BR");

  let stage: Stage | null = null;
  const openR = rounds.find((r) => r.open);
  const openN = offices.find((o) => o.nominationStatus === "open");
  if (openR) {
    const done = new Set(attendance.filter((a) => a.roundId === openR.id).map((a) => a.voterId));
    const office = offices.find((o) => o.id === openR.officeId)!;
    stage = {
      kind: "round",
      officeId: office.id,
      officeName: office.name,
      roundId: openR.id,
      number: openR.number,
      done: done.size,
      missing: missing(done),
    };
  } else if (openN) {
    const done = new Set(nominations.filter((n) => n.officeId === openN.id).map((n) => n.nominatorId));
    stage = {
      kind: "nomination",
      officeId: openN.id,
      officeName: openN.name,
      maxNominations: openN.maxNominations,
      done: done.size,
      missing: missing(done),
    };
  }

  const eligible = voters.filter((v) => v.canBeElected && !electedIds.has(v.id)).map(({ id, name }) => ({ id, name }));
  const snapshots = offices.map((o) => {
    const officeRounds = rounds.filter((r) => r.officeId === o.id);
    const officeNominations = nominations.filter((n) => n.officeId === o.id);
    return {
      id: o.id,
      name: o.name,
      position: o.position,
      rule: o.rule,
      maxNominations: o.maxNominations,
      nominationStatus: o.nominationStatus,
      mandateRole: o.mandateRole,
      elected: o.electedVoterId ? { id: o.electedVoterId, name: nameOf.get(o.electedVoterId) ?? "" } : null,
      electedAt: o.electedAt,
      electedNote: o.electedNote,
      nominators: new Set(officeNominations.map((n) => n.nominatorId)).size,
      nominees: [...new Set(officeNominations.map((n) => n.nomineeId))],
      candidacies: candidacies
        .filter((k) => k.officeId === o.id)
        .map((k) => ({
          voterId: k.voterId,
          name: nameOf.get(k.voterId) ?? "",
          status: k.status,
          nominations: officeNominations.filter((n) => n.nomineeId === k.voterId).length,
        }))
        .sort((a, b) => b.nominations - a.nominations || byName(a, b)),
      rounds: officeRounds.map((r) => {
        const candidates = roundCands
          .filter((rc) => rc.roundId === r.id)
          .map((rc) => ({ id: rc.voterId, name: nameOf.get(rc.voterId) ?? "" }))
          .sort(byName);
        return {
          id: r.id,
          number: r.number,
          open: r.open,
          voted: attendance.filter((a) => a.roundId === r.id).length,
          candidates,
          result: r.open
            ? null
            : tally({
                votes: votes.filter((v) => v.roundId === r.id).map((v) => v.c),
                candidates,
                rule: o.rule,
                round: r.number,
              }),
        };
      }),
    };
  });
  const officeList = snapshots.map((o) => {
    const workflow = officeWorkflow(o, { eligible, stage });
    return { ...o, state: workflow.state, started: workflow.started, workflow };
  });

  return {
    election,
    now: new Date().toISOString(),
    votingLink: process.env.WEB_URL ? `${process.env.WEB_URL}/votar` : null,
    phase: electionPhase(officeList.map((o) => o.state)),
    quorum: { total: voters.length, present: present.length },
    stage,
    offices: officeList,
    eligible,
  };
}
