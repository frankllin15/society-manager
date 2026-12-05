import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { clientIp } from "../platform/rate-limit";
import { electionStream } from "./live";
import { checkIn, nominate, type Voter, vote, voterByCode, voterState } from "./voting";

// Tela do eleitor, sem login: o código de 6 caracteres vai no header X-Voter-Code.
type VoterEnv = { Variables: { voter: Voter } };

const requireVoter = createMiddleware<VoterEnv>(async (c, next) => {
  c.set("voter", await voterByCode(c.req.header("x-voter-code"), clientIp(c.req.header("x-forwarded-for"))));
  await next();
});

export const votingRoutes = new Hono()
  .post("/entrar", zValidator("json", z.object({ code: z.string().max(20) })), async (c) =>
    c.json(await checkIn(await voterByCode(c.req.valid("json").code, clientIp(c.req.header("x-forwarded-for"))))),
  )

  .get("/", requireVoter, async (c) => c.json(await voterState(c.var.voter)))

  // Avisos ao vivo para o celular: só mudanças de etapa e presença, nunca cada voto (seriam centenas de buscas à toa).
  .get("/stream", requireVoter, (c) => electionStream(c, c.var.voter.electionId, ["stage"]))

  .post(
    "/indicar",
    requireVoter,
    zValidator("json", z.object({ officeId: z.uuid(), nominees: z.array(z.uuid()).min(1).max(50) })),
    async (c) => {
      const { officeId, nominees } = c.req.valid("json");
      return c.json(await nominate(c.var.voter, officeId, [...new Set(nominees)]));
    },
  )

  .post(
    "/votar",
    requireVoter,
    zValidator("json", z.object({ roundId: z.uuid(), option: z.union([z.uuid(), z.literal("blank")]) })),
    async (c) => {
      const { roundId, option } = c.req.valid("json");
      return c.json(await vote(c.var.voter, roundId, option));
    },
  );
