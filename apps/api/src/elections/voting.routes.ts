import { schema } from "@sm/db";
import { normalizeVoterCode, voterCodePattern } from "@sm/shared";
import { zValidator } from "@hono/zod-validator";
import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { db } from "../platform/db";
import { eligibleVoters, isUniqueViolation, lockElection, logEvent, notifyElection, openNomination, openRound, roundCandidates } from "./elections";
import type { Tx } from "../platform/db";
import { electionStream } from "./live";
import { clientIp, rateLimiter } from "../platform/rate-limit";

// Tela do eleitor, sem login: o código de 6 caracteres vai no header X-Voter-Code.
// Só código inexistente conta para o limite: pelo túnel ou no Wi-Fi do local, todos os celulares chegam com o mesmo IP.
// Com 32^6 ≈ 1 bilhão de códigos, 30 erros em 10 minutos não chegam perto de acertar um.
const wrongCodes = rateLimiter(30, 10 * 60 * 1000);

type Voter = typeof schema.electionVoters.$inferSelect;
type VoterEnv = { Variables: { voter: Voter } };

// Erros que a tela do eleitor traduz: etapa fechada, opção inválida, presença, envio repetido.
type VoterError = "closed" | "candidate" | "limit" | "absent" | "duplicate";
const voterError = (error: VoterError) => new HTTPException(409, { res: Response.json({ error }, { status: 409 }) });

async function voterByCode(raw: string | undefined, ip: string) {
  if (wrongCodes.blocked(ip)) throw new HTTPException(429, { res: Response.json({ error: "too_many_requests" }, { status: 429 }) });
  const code = normalizeVoterCode(raw ?? "");
  const [voter] = voterCodePattern.test(code) ? await db.select().from(schema.electionVoters).where(eq(schema.electionVoters.code, code)) : [];
  if (!voter) {
    wrongCodes.hit(ip);
    throw new HTTPException(401, { res: Response.json({ error: "voter_unknown" }, { status: 401 }) });
  }
  return voter;
}

const requireVoter = createMiddleware<VoterEnv>(async (c, next) => {
  c.set("voter", await voterByCode(c.req.header("x-voter-code"), clientIp(c.req.header("x-forwarded-for"))));
  await next();
});

// Trava a eleição para leitura (espera a mesa fechar a etapa) e o próprio eleitor (impede dois envios ao mesmo tempo).
async function lockVoter(tx: Tx, voter: Voter) {
  await lockElection(tx, voter.electionId, "share");
  const [v] = await tx.select().from(schema.electionVoters).where(eq(schema.electionVoters.id, voter.id)).for("update");
  if (!v?.present) throw voterError("absent");
  return v;
}

async function voterState(voter: Voter) {
  const [[election], [org]] = await Promise.all([
    db.select({ name: schema.elections.name }).from(schema.elections).where(eq(schema.elections.id, voter.electionId)),
    db.select({ name: schema.organizations.name }).from(schema.organizations).where(eq(schema.organizations.id, voter.organizationId)),
  ]);
  const base = { voter: { name: voter.name, present: voter.present }, election: election?.name ?? "", organization: org?.name ?? "" };

  const round = await openRound(db, voter.electionId);
  if (round) {
    const [att] = await db
      .select({ votedAt: schema.electionAttendance.votedAt })
      .from(schema.electionAttendance)
      .where(and(eq(schema.electionAttendance.roundId, round.round.id), eq(schema.electionAttendance.voterId, voter.id)));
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
      .where(and(eq(schema.electionNominations.officeId, office.id), eq(schema.electionNominations.nominatorId, voter.id)))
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

export const votingRoutes = new Hono()
  // Entrar com o código credencia como presente (decisão da sociedade: os códigos são entregues na assembleia).
  .post("/entrar", zValidator("json", z.object({ code: z.string().max(20) })), async (c) => {
    const voter = await voterByCode(c.req.valid("json").code, clientIp(c.req.header("x-forwarded-for")));
    if (!voter.present) {
      const [updated] = await db
        .update(schema.electionVoters)
        .set({ present: true })
        .where(and(eq(schema.electionVoters.id, voter.id), eq(schema.electionVoters.present, false)))
        .returning();
      if (updated) {
        await logEvent(db, { id: voter.electionId, organizationId: voter.organizationId }, "check_in", `${voter.name} credenciou-se com o código (presente)`, null);
        // "progress": a presença aparece no painel e no telão; os outros celulares não mudam.
        await notifyElection(db, voter.electionId, "progress");
      }
      voter.present = true;
    }
    return c.json(await voterState(voter));
  })

  .get("/", requireVoter, async (c) => c.json(await voterState(c.var.voter)))

  // Avisos ao vivo para o celular: só mudanças de etapa e presença, nunca cada voto (seriam centenas de buscas à toa).
  .get("/stream", requireVoter, (c) => electionStream(c, c.var.voter.electionId, ["stage"]))

  .post("/indicar", requireVoter, zValidator("json", z.object({ officeId: z.uuid(), nominees: z.array(z.uuid()).min(1).max(50) })), async (c) => {
    const { officeId } = c.req.valid("json");
    const nominees = [...new Set(c.req.valid("json").nominees)];
    await db.transaction(async (tx) => {
      const v = await lockVoter(tx, c.var.voter);
      const office = await openNomination(tx, v.electionId);
      if (!office || office.id !== officeId) throw voterError("closed");
      if (nominees.length > office.maxNominations) throw voterError("limit");
      const ok = new Set((await eligibleVoters(tx, v.electionId)).map((e) => e.id));
      if (!nominees.every((n) => ok.has(n))) throw voterError("candidate");
      const [already] = await tx
        .select()
        .from(schema.electionNominations)
        .where(and(eq(schema.electionNominations.officeId, office.id), eq(schema.electionNominations.nominatorId, v.id)))
        .limit(1);
      if (already) throw voterError("duplicate");
      await tx.insert(schema.electionNominations).values(nominees.map((nomineeId) => ({ officeId: office.id, nominatorId: v.id, nomineeId })));
      await notifyElection(tx, v.electionId, "progress");
    });
    return c.json(await voterState(c.var.voter));
  })

  .post("/votar", requireVoter, zValidator("json", z.object({ roundId: z.uuid(), option: z.union([z.uuid(), z.literal("blank")]) })), async (c) => {
    const { roundId, option } = c.req.valid("json");
    try {
      await db.transaction(async (tx) => {
        const v = await lockVoter(tx, c.var.voter);
        const round = await openRound(tx, v.electionId);
        if (!round || round.round.id !== roundId) throw voterError("closed");
        const candidate = option === "blank" ? null : option;
        if (candidate && !(await roundCandidates(tx, roundId)).some((r) => r.id === candidate)) throw voterError("candidate");
        // A chave de comparecimento impede voto duplo; o voto vai para outra tabela, sem eleitor e sem data.
        await tx.insert(schema.electionAttendance).values({ roundId, voterId: v.id });
        await tx.insert(schema.electionVotes).values({ roundId, candidateVoterId: candidate });
        await notifyElection(tx, v.electionId, "progress");
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw voterError("duplicate");
      throw e;
    }
    return c.json(await voterState(c.var.voter));
  });
