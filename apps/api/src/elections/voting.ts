import { schema } from "@sm/db";
import { normalizeVoterCode, voterCodePattern } from "@sm/shared";
import { and, asc, eq } from "drizzle-orm";
import { db, type Tx } from "../platform/db";
import { rateLimiter } from "../platform/rate-limit";
import { refuse } from "../platform/refusal";
import {
  eligibleVoters,
  isUniqueViolation,
  lockElection,
  logEvent,
  notifyElection,
  openNomination,
  openRound,
  roundCandidates,
} from "./elections";

// O eleitor na votação, sem login, pelo código de 6 caracteres: credenciar-se, indicar e votar.
// Só código inexistente conta para o limite: pelo túnel ou no Wi-Fi do local, todos os celulares chegam com o mesmo IP.
// Com 32^6 ≈ 1 bilhão de códigos, 30 erros em 10 minutos não chegam perto de acertar um.
const wrongCodes = rateLimiter(30, 10 * 60 * 1000);

export type Voter = typeof schema.electionVoters.$inferSelect;
// Erros que a tela do eleitor traduz: etapa fechada, opção inválida, presença, envio repetido.
type VoterError = "vote_closed" | "vote_candidate" | "vote_limit" | "vote_absent" | "vote_duplicate";
const voterError = (error: VoterError) => refuse(error, 409);

/** O eleitor do código; código errado conta para o limite do IP. */
export async function voterByCode(raw: string | undefined, ip: string) {
  if (wrongCodes.blocked(ip)) throw refuse("too_many_codes", 429);
  const code = normalizeVoterCode(raw ?? "");
  const [voter] = voterCodePattern.test(code)
    ? await db.select().from(schema.electionVoters).where(eq(schema.electionVoters.code, code))
    : [];
  if (!voter) {
    wrongCodes.hit(ip);
    throw refuse("voter_unknown", 401);
  }
  return voter;
}

// Trava a eleição para leitura (espera a mesa fechar a etapa) e o próprio eleitor (impede dois envios ao mesmo tempo).
async function lockVoter(tx: Tx, voter: Voter) {
  await lockElection(tx, voter.electionId, "share");
  const [v] = await tx.select().from(schema.electionVoters).where(eq(schema.electionVoters.id, voter.id)).for("update");
  if (!v?.present) throw voterError("vote_absent");
  return v;
}

/** O que o celular mostra: a Etapa aberta e o que o eleitor já fez nela. */
export async function voterState(voter: Voter) {
  const [[election], [org]] = await Promise.all([
    db.select({ name: schema.elections.name }).from(schema.elections).where(eq(schema.elections.id, voter.electionId)),
    db
      .select({ name: schema.organizations.name })
      .from(schema.organizations)
      .where(eq(schema.organizations.id, voter.organizationId)),
  ]);
  const base = {
    voter: { name: voter.name, present: voter.present },
    election: election?.name ?? "",
    organization: org?.name ?? "",
  };

  const round = await openRound(db, voter.electionId);
  if (round) {
    const [att] = await db
      .select({ votedAt: schema.electionAttendance.votedAt })
      .from(schema.electionAttendance)
      .where(
        and(eq(schema.electionAttendance.roundId, round.round.id), eq(schema.electionAttendance.voterId, voter.id)),
      );
    return {
      ...base,
      stage: {
        kind: "round" as const,
        roundId: round.round.id,
        officeName: round.officeName,
        number: round.round.number,
        votedAt: att?.votedAt ?? null,
        candidates: att ? [] : await roundCandidates(db, round.round.id),
      },
    };
  }

  const office = await openNomination(db, voter.electionId);
  if (office) {
    const mine = await db
      .select({ name: schema.electionVoters.name })
      .from(schema.electionNominations)
      .innerJoin(schema.electionVoters, eq(schema.electionVoters.id, schema.electionNominations.nomineeId))
      .where(
        and(eq(schema.electionNominations.officeId, office.id), eq(schema.electionNominations.nominatorId, voter.id)),
      )
      .orderBy(asc(schema.electionVoters.name));
    return {
      ...base,
      stage: {
        kind: "nomination" as const,
        officeId: office.id,
        officeName: office.name,
        maxNominations: office.maxNominations,
        mine: mine.map((m) => m.name),
        options: mine.length ? [] : await eligibleVoters(db, voter.electionId),
      },
    };
  }
  return { ...base, stage: null };
}

/** Entrar com o código credencia como presente (decisão da sociedade: os códigos são entregues na assembleia). */
export async function checkIn(voter: Voter) {
  if (!voter.present) {
    const [updated] = await db
      .update(schema.electionVoters)
      .set({ present: true })
      .where(and(eq(schema.electionVoters.id, voter.id), eq(schema.electionVoters.present, false)))
      .returning();
    if (updated) {
      await logEvent(
        db,
        { id: voter.electionId, organizationId: voter.organizationId },
        "check_in",
        `${voter.name} credenciou-se com o código (presente)`,
        null,
      );
      // "progress": a presença aparece no painel e no telão; os outros celulares não mudam.
      await notifyElection(db, voter.electionId, "progress");
    }
    voter.present = true;
  }
  return voterState(voter);
}

// O eleitor escreve na própria transação, sem orgWrite: ele não é da Diretoria e o voto não vai para o Histórico.
export async function nominate(voter: Voter, officeId: string, nominees: string[]) {
  await db.transaction(async (tx) => {
    const v = await lockVoter(tx, voter);
    const office = await openNomination(tx, v.electionId);
    if (!office || office.id !== officeId) throw voterError("vote_closed");
    if (nominees.length > office.maxNominations) throw voterError("vote_limit");
    const ok = new Set((await eligibleVoters(tx, v.electionId)).map((e) => e.id));
    if (!nominees.every((n) => ok.has(n))) throw voterError("vote_candidate");
    const [already] = await tx
      .select()
      .from(schema.electionNominations)
      .where(and(eq(schema.electionNominations.officeId, office.id), eq(schema.electionNominations.nominatorId, v.id)))
      .limit(1);
    if (already) throw voterError("vote_duplicate");
    await tx
      .insert(schema.electionNominations)
      .values(nominees.map((nomineeId) => ({ officeId: office.id, nominatorId: v.id, nomineeId })));
    await notifyElection(tx, v.electionId, "progress");
  });
  return voterState(voter);
}

export async function vote(voter: Voter, roundId: string, option: string) {
  try {
    await db.transaction(async (tx) => {
      const v = await lockVoter(tx, voter);
      const round = await openRound(tx, v.electionId);
      if (!round || round.round.id !== roundId) throw voterError("vote_closed");
      const candidate = option === "blank" ? null : option;
      if (candidate && !(await roundCandidates(tx, roundId)).some((r) => r.id === candidate))
        throw voterError("vote_candidate");
      // A chave de comparecimento impede voto duplo; o voto vai para outra tabela, sem eleitor e sem data.
      await tx.insert(schema.electionAttendance).values({ roundId, voterId: v.id });
      await tx.insert(schema.electionVotes).values({ roundId, candidateVoterId: candidate });
      await notifyElection(tx, v.electionId, "progress");
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw voterError("vote_duplicate");
    throw e;
  }
  return voterState(voter);
}
